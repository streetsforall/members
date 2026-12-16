import pino, { type Logger } from 'pino';
import Stripe from 'stripe';

// Used for any loggers not passed as arguments
const defaultLogger = pino();

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY as string, {});

/**
 * Retrieve customer from Stripe
 * (Stripe does not always include customer information in event data, so must retrieve seperately)
 * @param data.customerId - Stripe customer id
 * @param logger - Instance used for logging
 * @returns Stripe customer record
 */
async function getCustomer(
  data: { customerId: string },
  logger: Logger = defaultLogger,
) {
  const childLogger = logger.child({ step: 'get_stripe_customer' });

  const { customerId } = data;

  try {
    childLogger.debug('Retriving customer from Stripe');

    const customer = await stripe.customers.retrieve(customerId);
    childLogger.debug(customer, 'Retrieved customer');

    return customer;
  } catch (error) {
    childLogger.error(error);

    return;
  }
}

/**
 * Retrieve session from Stripe
 * @param data.sessionId - Stripe session id
 * @param logger - Instance used for logging
 * @returns Stripe session record
 */
async function getSession(
  data: { sessionId: string },
  logger: Logger = defaultLogger,
) {
  const childLogger = logger.child({ step: 'get_stripe_session' });

  const { sessionId } = data;

  try {
    childLogger.debug('Retriving session from Stripe');

    const session = await stripe.checkout.sessions.retrieve(sessionId);
    childLogger.debug(session, 'Retrieved session');

    return session;
  } catch (error) {
    childLogger.error(error);

    return;
  }
}

/**
 * Retrieve subscription from Stripe
 * @param data.subscriptionId - Stripe subscription id
 * @param logger - Instance used for logging
 * @returns Stripe subscription record
 */
async function getSubscription(
  data: { subscriptionId: string },
  logger: Logger = defaultLogger,
) {
  const childLogger = logger.child({ step: 'get_stripe_subscription' });

  const { subscriptionId } = data;

  try {
    childLogger.debug('Retriving subscription from Stripe');

    const subscription = await stripe.subscriptions.retrieve(subscriptionId);
    childLogger.debug(subscription, 'Retrieved subscription');

    return subscription;
  } catch (error) {
    childLogger.error(error);

    return;
  }
}

/**
 * Update subscription in Stripe
 * @param subscriptionId - Stripe subscription id
 * @param data - Stripe subscription data
 * @param logger - Instance used for logging
 * @returns Stripe subscription record
 */
async function updateSubscription(
  subscriptionId: string,
  data: Stripe.SubscriptionUpdateParams,
  logger: Logger = defaultLogger,
) {
  const childLogger = logger.child({ step: 'update_stripe_subscription' });

  const { metadata } = data;

  try {
    childLogger.debug('Updating subscription in Stripe');

    const subscription = await stripe.subscriptions.update(subscriptionId, {
      metadata,
    });
    childLogger.debug(subscription, 'Updated subscription');

    return subscription;
  } catch (error) {
    childLogger.error(error);

    return;
  }
}

/**
 * Retrieve payment intent line items from Stripe
 * @param data.paymentIntentId - Stripe payment itent id
 * @param logger - Instance used for logging
 * @returns Stripe payment line item records
 */
async function getPaymentIntentLineItems(
  data: { paymentIntentId: string },
  logger: Logger = defaultLogger,
) {
  const childLogger = logger.child({
    step: 'get_stripe_payment_itent_line_items',
  });

  const { paymentIntentId } = data;

  try {
    childLogger.debug('Retriving payment intent line items from Stripe');

    const paymentIntentLineItems = (
      await stripe.paymentIntents.listAmountDetailsLineItems(paymentIntentId)
    ).data;
    childLogger.debug(
      paymentIntentLineItems,
      'Retrieved payment intent line items',
    );

    return paymentIntentLineItems;
  } catch (error) {
    childLogger.error(error);

    return;
  }
}

/**
 * Generate Stripe promotion code for specified coupon
 * @param data.couponId - Stripe coupon id
 * @param logger - Instance used for logging
 * @returns Stripe payment line item records
 */
async function generatePromotionCode(
  data: { couponId: string },
  logger: Logger = defaultLogger,
) {
  const childLogger = logger.child({ step: 'generate_stripe_promo_code' });

  const { couponId } = data;

  try {
    childLogger.debug('Creating promotion code in Stripe');

    const promotionCode = await stripe.promotionCodes.create({
      promotion: {
        type: 'coupon',
        coupon: couponId,
      },
      max_redemptions: 1,
    });
    childLogger.debug(promotionCode, 'Created promotion code in Stripe');

    return promotionCode.code;
  } catch (error) {
    childLogger.error(error);

    return;
  }
}

export {
  getCustomer,
  getSession,
  getSubscription,
  updateSubscription,
  getPaymentIntentLineItems,
  generatePromotionCode,
};
