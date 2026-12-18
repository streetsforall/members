# Membership Program

This is a web app for managing the SFA membership program. It is both the frontend application that members can sign into as well as the API endpoints for multiple utilities.

The members data lives in a Digital Ocean PostgreSQL database. 

Resources:
- [Printful API](https://developers.printful.com/docs/#tag/Orders-API/operation/createOrder)
- [Stripe API](https://docs.stripe.com/api/subscriptions)
- [Mailchimp API](https://github.com/mailchimp/mailchimp-marketing-node/)


## Simplified New Member Lifecycle
1. A new member signs up. This is done using Stripe and will call `membership.streetsforall.org/api/stipe_members`
2. We check the member payment and assign them a tier (1, 2, 3). We log the user to our database (table: `members` and `member_updates`)
3. We place an API call to [Printful](https://developers.printful.com/docs/#tag/Orders-API/operation/createOrder) to order merch depending on the tier of the user. We log the order in our database (table: `merch_orders`)
4. We update the user in our [Mailchimp]((https://github.com/mailchimp/mailchimp-marketing-node/) Audience 
4. We generate an email verification and post it to our database (table: `email_verification_tokens`)
4. We fire an email to the user with their login link and welcoming them to the program.

## Setting up a development environment

(There are other variables specified in `.env.example` that are required, but this covers the more complicated ones.)

### Database

Set up a local Postgres database to hold store memberships, merch orders, email attempts, discount codes, and more. An easy way is to use [Docker](https://hub.docker.com/_/postgres). Then fill out the `DO_` environment variables.

### Email

An email server is required to send welcome and login emails. You can use your Gmail account by creating an [app password](https://support.google.com/accounts/answer/185833) and setting the `EMAIL_` environment variables.

### Zapier

A Zapier webhook is used for triggering notifications. For development purposes, you can create a dummy webhook using [webhook.site](https://webhook.site). Update the `MEMBER_ZAP` environment variable with the webhook URL.

### Stripe

1. Create a [sandbox](https://docs.stripe.com/sandboxes).

2. Install the [Stripe CLI](https://docs.stripe.com/stripe-cli).

3. Connect your CLI to Stripe by logging in:

   ```sh
   stripe login
   ```

   This should provide you with the necessary `STRIPE_SECRET_KEY`.

4. Open the Developer Workbench in the Stripe sandbox, then go to **Webhooks**.

5. Create two webhooks:

   Name|URL|Events
   -|-|-
   **subscriptions**|https://test.members.streetsforall.org/api/subscriptions|`customer.subscription.created`,`customer.subscription.deleted`,`customer.subscription.updated`
   **sessions**|https://test.members.streetsforall.org/api/sessions|`checkout.sessions.completed`

> [!NOTE]
> The `test` subdomain isn't actually real. But we use it in the sandbox to make sure no webhook calls affect our production instance. (They will be redirected in a subsequent step.)

6. For the **subscriptions** and **sessions** webhooks, get the **Signing secret** from the Developer Workbench and update the `STRIPE_SUBSCRIPTIONS_HOOK_SECRET` and `STRIPE_SESSIONS_HOOK_SECRET` environment variables, respectively.

7. Start the listener to redirect webooks requests to your local machine:

   ```sh
   stripe listen --load-from-webhooks-api --all-snapshot --forward-to localhost:3000
   ```

   This will route requests in the sandbox to the `/api/subscriptions` and `/api/sessions` endpoints to your local machine. And your local machine will appear as a new destination in developer workbench.

> [!IMPORTANT]
> You will need to keep this running to forward the requests, so it's best to do so in a separate terminal window.

### Next.js

Install dependencies:
```sh
npm Install
```

Then start the local development server:
```sh
npm run dev
```

### Creating test transactions

You can perform test transactions in the Stripe sandbox UI, which should call the webhook in the local destination.

> [!TIP]
> Stripe provides [dummy credit card numbers](https://docs.stripe.com/testing) you can use to create test transactions in the sandbox.

Alternatively, you can [trigger](https://docs.stripe.com/cli/trigger) specific webhook events directly by running the following (in a _different_ terminal window).:

```sh
stripe trigger <event>
```

This will send the event to the sandbox, which should then forward it back to your local machine if you've set everything up correctly.

> [!CAUTION]
> We currently do not have non-production environments for Printful or Mailchimp. So be sure to immediately cancel any orders that are created in Printful, and archive any contacts that are created in Mailchimp.

## Gift cards

### Overview

We sell virtual "gift cards" that allow one person (gifter) to purchase a subscription for someone else (giftee). The giftee can then apply the gift card to a membership.

![](https://github.com/user-attachments/assets/19dcadfd-304e-4be1-8d3c-b9a1ef3d71be)

<details>
<summary>Diagram source</summary>

Editor at https://mermaid.live

```
---
config:
  theme: redux-dark-color
---
usecase-beta
direction LR

actor Gifter
actor Giftee
Purchase("Purchase gift card")
Send("Promo code sent to giftee (and gifter)")
Use("Apply promo code to subscription")
Subscribe("Normal subscription flow")

Gifter --> Purchase
Purchase --> Send
Send --> Gifter
Send --> Giftee

Giftee --> Use
Use --> Subscribe
```

</details>

The gift cards are set up as one-time purchase products, and there is one for each membership tier they're meant to convey.

They are made possible by Stripe [coupons and promotion codes](https://docs.stripe.com/billing/subscriptions/coupons). A coupon is the actual discount (a combination of an amount, the duration, the product). A promotion code is a code that allows a purchaser to apply the associated discount. Multiple promotion codes can be configured for a particular coupon.

In our environment, we have one coupon for each of the membership tiers. Whenever someone purchases a gift card, our webhook generates a promotion code for the coupon that's associated with the tier the gift card's for.

### Flow

![](https://github.com/user-attachments/assets/3ec87d66-9171-4645-9ccd-ca0fb0d67de8)

<details>
<summary>Diagram source</summary>

Editor at https://mermaid.live

```
---
config:
  theme: redux-dark-color
---
sequenceDiagram
    autonumber
    actor Gifter
    actor Giftee
    participant PricingTable as Gift Card Pricing Table
    participant Webhook as Webook (session)
    participant Stripe

    activate Gifter
    Gifter->>PricingTable: Purchase gift card

    Note over PricingTable: Collect recipient name and email

    PricingTable->>Webhook: Session completed

    Webhook->>Webhook: Confirm one-time purchase (not subscription)
    Webhook->>Webhook: Check product purchased against configured gift card product ids
    Webhook->>Stripe: Generate new promo code
    Stripe->>Stripe: Create promo code under coupon configured for the gift card tier
    Stripe-->>Webhook: Promo code

    Webhook-->>Gifter: Send email
    deactivate Gifter

    activate Giftee
    Webhook-->>Giftee: Send email
    deactivate Giftee
```

</details>

1. The gift card sender (gifter) purchases a gift card through the Stripe pricing table embedded on the `/gift-cards` page. The checkout page collects their information as well as the name and email of the intended gift card recipient (giftee).
2. The purchase triggers the `checkout.session.completed` webhook.
3. The webhook code in `sessions.ts` first distinguishes between recurring purchases (which would lead to the normal subscription flow) or one-time purchases (indicating this gift card flow).
4. If the gift card flow continues, it checks the product code of the item in the order against the configured `GIFT_CARD_TIER_<#>_PRODUCT_ID` environment variables to confirm the item is a gift card.
5. It then calls Stripe to generate a random promotion code for the coupon configured in the `GIFT_CARD_TIER_<#>_COUPON_ID` environment variable associated with the tier from the first environment variable.
6. Then the webhook sends emails to the gifter and the giftee. The emails contain the promotion code as well as the Stripe payment link where the giftee can apply it to the membership tier the gift card was for. This payment link is configured in the associated `GIFT_CARD_TIER_<#>_TARGET_PAYMENT_LINK` environment variable.
7. When the giftee uses the promotion code on the payment link page, the normal subscription flow is triggered (but with a $0 charge for the duration of the coupon).

### Configuration

Gift cards for all three tiers have already been configured, but these steps are here for reference. To add a new gift card:

1. Configure the gift card:
   1. In Stripe, create a new product for the gift card.
      - The price should be the annual amount, and it should be a one-time payment.
   2. Use its product id for the `GIFT_CARD_TIER_<#>_PRODUCT_ID` environment variable.
   3. Create a payment link and/or pricing table for the gift card.
      - Collect customers' billing address
      - Collect phone numbers
      - Add custom fields for "Recipient Name" and "Recipient Email" (_**It's important to keep this naming convention, because it's hardcoded in the webhook.**_)
2. Configure the coupon:
   1. In Stripe, create a new coupon (**Coupons** tab on the **Product catalog** page).
      - It should be configured for either 100% off for 12 months or a fixed amount equivalant to the gift card for one invoice.
      - **Apply to specific products** should be set to the membership tier it's for.
   2. Use the coupon id for the `GIFT_CARD_TIER_<#>_COUPON_ID` environment variable.
3. Configure the membership to accept the gift card:
   1. Enable promotion codes on the subscription payment link and or pricing table.
   2. Use membership payment link URL for the `GIFT_CARD_TIER_<#>_TARGET_PAYMENT_LINK` environment variable. (This will be the page to which the giftee will be pointed to start their membership.)

The steps above should be repeated for each tier's gift card. Therefore, the three environment variables above need to be set for each of the three tiers:

Tier|Gift Card Product Id|Membership Coupon Id|Membership Payment Link
-|-|-|-
1|`GIFT_CARD_TIER_1_PRODUCT_ID`|`GIFT_CARD_TIER_1_COUPON_ID`|`GIFT_CARD_TIER_1_TARGET_PAYMENT_LINK`
2|`GIFT_CARD_TIER_2_PRODUCT_ID`|`GIFT_CARD_TIER_2_COUPON_ID`|`GIFT_CARD_TIER_2_TARGET_PAYMENT_LINK`
3|`GIFT_CARD_TIER_3_PRODUCT_ID`|`GIFT_CARD_TIER_3_COUPON_ID`|`GIFT_CARD_TIER_3_TARGET_PAYMENT_LINK`

Additionally, the following environment variables are required to display the pricing tables:
- `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`: This is just required for publishing anything on the front-end.
- `STRIPE_SUBSCRIPTION_PRICING_TABLE_ID`: This is for the normal subscription tier pricing table.
- `STRIPE_GIFT_CARD_PRICING_TABLE_ID`: This is for the pricing table of the gift cards.

## Analytics

In order to track metrics about subscriptions, analytics are collected when a new member signs up. To faciliate this, there is a custom `/confirmation` page that Stripe redirects the user to after the checkout process is complete.

> [!TIP]
> This is configured on the Stripe side in the dashboard, under **Payments**, on the **Payment Links** page. The confirmation page is set by editing a link and going to the **After payment** tab. Refer to the [Stripe documentation](https://docs.stripe.com/payment-links/url-parameters#track-campaigns-with-utm-codes) for more information.

The analytics are only registered if the checkout session is validated and if the subscription hadn't already been logged in the database. (This is to prevent duplicate events being registered due to page refreshes.) This is done by a calling the Stripe API to retreive the session information. To cover all our bases currently, both a page view and an event trigger is registered in both Meta and Umami. (This may change as we refine the process in the future.) Since Umami is also used at the app level to track general page visits, there are two different root `layout.tsx` files:

1. Under `(confirmation)/`: This is only used for the confirmation page Stripe redirects to after checkout is complete.
2. Under `(main)/`: This is used for all other pages.

_(These parentheses-wrapped folders are Next.js [route groups](https://nextjs.org/docs/app/getting-started/project-structure#creating-multiple-root-layouts).)_

The only difference between these two is that `(confirmation)/layout.tsx` initializes Umami _without_ automatically registering _all_ page views. This allows them to be registered programatically (only when the checkout session has been validated). (This isn't necessary for the Meta Pixel, because it isn't used in the rest of the app.)

### Viewing metrics

#### Meta Pixel

Meta doesn't automatically register UTM parameters with page views, so they are only available in events. Meta's real-time information is meant more for testing purposes, but processed metrics are available almost instantaneously.

##### Real-time

Navigate to the [Events Manager](https://eventsmanager.facebook.com) and select the appropriate dataset. Go to the **Test events** tab.

##### Processed

Navigate to the [Events Manager](https://eventsmanager.facebook.com) and select the appropriate dataset. The table at the bottom of the **Overview** tab should display both `PageView` and `Subscribe` events.

#### Umami

Umami doesn't display detailed properties about page views or events in real-time. However, processed metrics with this information are available almost instantaneously.

##### Real-time

Navigate to **Traffic** &rarr; **Realtime**.

##### Processed

- **Page views:** Navigate to **Growth** &rarr; **UTM**.
- **Events:** Navigate to **Traffic** &rarr; **Events**. Select the `new-subscription` **Event** and the apporiate **Property** option corresponding the UTM tag you're interested in.

## Critical checklist for testing any code changes
- does the members table receive update?
- does the member_updates table receive changes?
- does the merch_orders table receive changes?
- can users still login?
- does Printful build orders?
- does mailchimp update user?
