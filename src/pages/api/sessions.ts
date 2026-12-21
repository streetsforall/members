import { type NextApiRequest, type NextApiResponse } from 'next';
import pino from 'pino';
import Stripe from 'stripe';
import { buffer } from 'micro';
import { setMemberShirt, setMemberUpdate } from '@/server/db';
import {
  sendGiftCardGifteeEmail,
  sendGiftCardGifterEmail,
  sendWelcomeEmail,
} from '@/server/email';
import { createOrder, ShirtSize } from '@/server/printful';
import { addToMailingList } from '@/server/mailchimp';
import {
  generatePromotionCode,
  getCustomer,
  getPaymentIntentLineItems,
  getSubscription,
} from '@/server/stripe';
import { calculateTier } from '@/server/utils';

const parentLogger = pino();

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY as string);
const endpointSecret = process.env.STRIPE_SESSIONS_HOOK_SECRET as string;

const giftCardTier1ProductId = process.env
  .STRIPE_GIFT_CARD_TIER_1_PRODUCT_ID as string;
const giftCardTier1CouponId = process.env
  .STRIPE_GIFT_CARD_TIER_1_COUPON_ID as string;
const giftCardTier1TargetPaymentLink = process.env
  .STRIPE_GIFT_CARD_TIER_1_TARGET_PAYMENT_LINK as string;

const giftCardTier2ProductId = process.env
  .STRIPE_GIFT_CARD_TIER_2_PRODUCT_ID as string;
const giftCardTier2CouponId = process.env
  .STRIPE_GIFT_CARD_TIER_2_COUPON_ID as string;
const giftCardTier2TargetPaymentLink = process.env
  .STRIPE_GIFT_CARD_TIER_2_TARGET_PAYMENT_LINK as string;

const giftCardTier3ProductId = process.env
  .STRIPE_GIFT_CARD_TIER_3_PRODUCT_ID as string;
const giftCardTier3CouponId = process.env
  .STRIPE_GIFT_CARD_TIER_3_COUPON_ID as string;
const giftCardTier3TargetPaymentLink = process.env
  .STRIPE_GIFT_CARD_TIER_3_TARGET_PAYMENT_LINK as string;

export const config = {
  api: {
    bodyParser: false,
  },
};

/**
 * Main request handler
 * @param req - Request object
 * @param res - Response object
 * @returns
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');

    return res.status(405).send('Method not allowed');
  }

  // Workaround because Stripe validation requires raw body which Next.js automatically parses
  const rawBody = await buffer(req);

  // Get the signature sent by Stripe
  const signature = req.headers['stripe-signature'] as string;

  let event;
  // Validate webhook request
  try {
    event = (await stripe.webhooks.constructEvent(
      rawBody,
      signature,
      endpointSecret,
    )) as Stripe.CheckoutSessionCompletedEvent;
  } catch (err) {
    parentLogger.error(
      { error: err.message },
      'Webhook signature verification failed',
    );

    return res.status(400).send('Webhook signature verification failed');
  }

  const session = event.data.object;

  // Create logger instance for request
  const logger = parentLogger.child({
    event_id: event.id,
    event_type: event.type,
  });

  logger.info({ step: 'incoming_request' }, 'Incoming request');

  // Handle the event
  switch (event.type) {
    /**
     * Completed checkout
     * Fires at the end of someone signing up and after the new subscriber is logged
     * This is when the shirt size is set for new members (weirdly the only Stipe API call that forwards custom fields).
     */
    case 'checkout.session.completed': {
      /**
       * Recurring subscription
       */
      if (
        session.mode === 'subscription' &&
        session.subscription &&
        session.customer
      ) {
        const customerId =
          typeof session.customer === 'string'
            ? session.customer
            : session.customer.id;
        const subscriptionId =
          typeof session.subscription === 'string'
            ? session.subscription
            : session.subscription.id;

        // Add to logger
        logger.setBindings({
          payment_type: 'recurring',
          customer_id: customerId,
          subscription_id: subscriptionId,
        });

        // Get customer and subscription details from Stripe
        const customer = (await getCustomer({ customerId })) as Stripe.Customer;
        const subscription = await getSubscription({ subscriptionId }, logger);

        // Prepare data
        const name = customer.name as string;
        const email = customer.email as string;
        const phone = customer.phone as string;

        const address =
          session.collected_information?.shipping_details?.address;
        const address1 = address?.line1 as string;
        const address2 = address?.line2;
        const city = address?.city as string;
        const stateCode = address?.state as string;
        const zip = address?.postal_code as string;
        const countryCode = address?.country as string;

        const amount = subscription?.items.data[0].plan.amount || 0;
        const interval = subscription?.items.data[0].plan.interval as
          | 'month'
          | 'year';
        const tier = calculateTier({ amount, interval }, logger);

        const shirtSize = (session?.custom_fields?.[0]?.dropdown?.value ||
          'l') as ShirtSize;

        logger.info(
          {
            step: 'complete_checkout',
            amount: amount / 100,
            tier,
          },
          'Checkout completed',
        );

        // Send welcome email
        await sendWelcomeEmail(
          {
            email,
            name,
            tier,
          },
          logger,
        );

        // Create merch order
        await createOrder(
          {
            shirtSize,
            name,
            address1,
            address2,
            city,
            stateCode,
            countryCode,
            zip,
            phone,
            email,
            tier,
          },
          logger,
        );

        // Record update in DB
        const update = `Merch ordered for ${session.customer_details?.name}`;
        const memberUpdate = {
          email,
          newTier: tier,
          update,
        };
        await setMemberUpdate(memberUpdate, logger);

        // Update member's shirt size in DB
        const memberShirtAdd = {
          email,
          size: shirtSize,
        };
        await setMemberShirt(memberShirtAdd, logger);

        await addToMailingList(
          {
            email,
            firstName: name.split(' ')[0],
            lastName: name.split(' ')[1],
            address1,
            address2: address2 ?? undefined,
            city,
            zip,
            countryCode,
            phone,
            tier,
          },
          logger,
        );

        return res.status(200).send('Checkout completed');
      } else if (
        /**
         * One-off
         */
        session.mode === 'payment' &&
        session.payment_intent &&
        typeof session.payment_intent === 'string'
      ) {
        const paymentIntentId = session.payment_intent;

        const senderName = session.customer_details?.name;
        const senderEmail = session.customer_details?.email;
        const amount = session.amount_subtotal || 0;
        const interval = 'year';
        const tier = calculateTier({ amount, interval }, logger);

        // Add to logger
        logger.setBindings({
          payment_type: 'one-time',
        });

        // Get items in order
        const paymentIntentLineItems = await getPaymentIntentLineItems(
          { paymentIntentId },
          logger,
        );
        if (!paymentIntentLineItems) return;

        // Maps gift gards to the coupons for which they should generate promo codes
        interface GiftCardMaping {
          productId: string; // Gift card purchased
          couponId: string; // Coupon it should trigger
          targetPaymentLink: string; // Payment link for the product the gift card can be used on
        }
        const giftCardConfig: GiftCardMaping[] = [
          {
            productId: giftCardTier1ProductId,
            couponId: giftCardTier1CouponId,
            targetPaymentLink: giftCardTier1TargetPaymentLink,
          },
          {
            productId: giftCardTier2ProductId,
            couponId: giftCardTier2CouponId,
            targetPaymentLink: giftCardTier2TargetPaymentLink,
          },
          {
            productId: giftCardTier3ProductId,
            couponId: giftCardTier3CouponId,
            targetPaymentLink: giftCardTier3TargetPaymentLink,
          },
        ];

        // Check if items are gift cards
        for (let i = 0; i < paymentIntentLineItems?.length; i++) {
          const productCode = paymentIntentLineItems[i].product_code;
          if (!productCode) continue;

          // Product code is substring of product id
          const mapping = giftCardConfig.find((element) =>
            element.productId.includes(productCode),
          );
          if (!mapping) continue;

          const { couponId, targetPaymentLink } = mapping;

          const promoCode = await generatePromotionCode({ couponId }, logger);

          // Send email
          const recipientName = session.custom_fields.find(
            (field) => field.key === 'recipientname',
          )?.text?.value;
          const recipientEmail = session.custom_fields.find(
            (field) => field.key === 'recipientemail',
          )?.text?.value;

          if (
            !senderName ||
            !senderEmail ||
            !promoCode ||
            !recipientName ||
            !recipientEmail
          )
            continue;

          logger.info(
            {
              step: 'complete_checkout',
              amount: amount / 100,
              tier,
            },
            'Checkout completed',
          );

          await sendGiftCardGifteeEmail(
            {
              gifterName: senderName,
              gifteeName: recipientName,
              gifteeEmail: recipientEmail,
              promoCode,
              targetPaymentLink,
              tier,
            },
            logger,
          );

          await sendGiftCardGifterEmail(
            {
              gifterName: senderName,
              gifterEmail: senderEmail,
              gifteeName: recipientName,
              promoCode,
              targetPaymentLink,
              tier,
            },
            logger,
          );

          // Record update in DB
          const update = `*${senderName}* puchased a *Tier ${tier}* gift card.`;
          const memberUpdate = {
            email: senderEmail,
            newTier: 0,
            update,
          };
          await setMemberUpdate(memberUpdate, logger);
        }

        return res.status(200).send('Checkout completed');
      }
    }

    default: {
      logger.error('Unhandled event type');

      return res.status(400).send('Invalid event type');
    }
  }
}
