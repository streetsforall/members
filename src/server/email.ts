'use server';

import pino, { type Logger } from 'pino';
import { getMemberByEmail, recordEmail, setSessionToken } from './db';
import { getTierName } from './utils';

const nodemailer = require('nodemailer');

// Used for any loggers not passed as arguments
const defaultLogger = pino();

// Instantiate mailer
const transporter = nodemailer.createTransport({
  host: process.env.EMAIL_SERVER_HOST,
  port: 465,
  secure: true, // Use `true` for port 465, `false` for all other ports
  auth: {
    user: process.env.EMAIL_SERVER_USER,
    pass: process.env.EMAIL_SERVER_PASSWORD,
  },
});

/**
 * Send welcome email with magic link for member login
 * @param membership - Membership data
 * @param logger - Instance used for logging
 * @returns
 */
async function sendWelcomeEmail(
  membership: { email: string; name: string; tier: number },
  logger: Logger = defaultLogger,
) {
  // Create logger instance for request
  const childLogger = logger.child({ step: 'send_welcome_email' });

  const { email, name, tier } = membership;

  const date = new Date().toLocaleString('en-US');
  const tierName = getTierName(tier);

  // Generate token
  const verificationToken = await setSessionToken({ email }, childLogger);

  try {
    await transporter.sendMail({
      from: `"Streets For All Membership" ${process.env.EMAIL_FROM}`,
      to: email,
      subject: `Welcome to the Streets For All Membership Club`,
      html: `
        <html>
          <body>
            <div
              style="
                font-size: 1.2rem;
                padding: 1rem 2rem;
                max-width: 30rem;
                margin: auto;
                font-family:
                  Helvetica Neue,
                  Arial,
                  sans-serif;
              "
            >
              <a target="_blank" href="https://members.streetsforall.org/">
                <img
                  style="max-width: 50%; margin: auto; width: 15rem; display: block"
                  src="cid:logo"
                />
              </a>

              <p>Hi ${name},</p>
              <p>
                Welcome to the Streets For All Membership Club! Thank you for your
                support. Your recurring contribution will directly help us continue our
                mission to make the streets of Los Angeles and California safe for all
                modes of transportation.
              </p>

                 <p>
                You can
                <a
                target="_blank"
                rel="noopener noreferrer"
                href="https://join.slack.com/t/streetsforall/shared_invite/zt-2zx6u45eb-6IUBHyCFy1NS8ZeTH2otBg"
              >join the Streets for All slack here.</a>
              </p>

              <p>
                Be sure to check out all the awesome perks included in your ${tierName}
                Tier membership by loging into your membership portal below:
              </p>

              <a
                target="_blank"
                rel="noopener noreferrer"
                style="cursor: pointer; color: white; text-decoration: none"
                href="${process.env.ROOT_URL}/link/${verificationToken}"
              >
                <button
                  style="
                    font-family:
                      Helvetica Neue,
                      Arial,
                      sans-serif;
                    font-size: 1.1rem;
                    padding: 1rem 1.5rem;
                    background-color: #0032ff;
                    border-color: #183963;
                    border-radius: 1rem;
                    margin: auto;
                    color: white;
                    display: block;
                    border: none;
                  "
                >
                  LOGIN
                </button>
              </a>

              <p>
                If the button does not work, try
                <a
                  target="_blank"
                  rel="noopener noreferrer"
                  href="${process.env.ROOT_URL}/link/${verificationToken}"
                  >this link</a
                >
                or reach out to membership@streetsforall.org. The link expires in 1 day.
              </p>
              <br />

              <p>
                Thank you for supporting our ongoing advocacy,<br />
                - The Streets For All team<br />
                🚎 🚲 👩🏻‍🦽🚶🏾🌳
              </p>
            </div>
          </body>
        </html>
      `,
      attachments: [
        {
          filename: 'members_club_logo.png',
          path: `${process.env.ROOT_URL}/members_club_logo.png`,
          cid: 'logo',
        },
      ],
    });

    childLogger.info('Welcome email successfully sent');

    await recordEmail(
      { date, type: 'welcome email', email, isSuccessful: true },
      childLogger,
    );

    // Empty return to prevent user enumeration
    return;
  } catch (error) {
    childLogger.error(error);

    throw error;
  }
}

/**
 * Send magic link for member login
 * @param email - Member's email
 * @returns
 */
async function sendLoginEmail(
  data: { email: string },
  logger: Logger = defaultLogger,
) {
  // Create logger instance for request
  const childLogger = logger.child({ step: 'send_login_email' });

  const { email } = data;

  const date = new Date().toLocaleString('en-US');

  // Retrieve member from db
  const member = await getMemberByEmail(email);

  // Return immediately if not found
  if (!member) {
    childLogger.debug('Member not found');

    await recordEmail(
      { date, type: 'login request', email, isSuccessful: false },
      childLogger,
    );

    // Empty return to prevent user enumeration
    return;
  }

  childLogger.debug(
    { customer_id: member.customer_id },
    'Retrieved member from database',
  );

  // Generate token
  const verificationToken = await setSessionToken({ email }, childLogger);

  try {
    await transporter.sendMail({
      from: `"Streets For All Membership" ${process.env.EMAIL_FROM}`,
      to: email,
      subject: `Your Streets For All Membership Login Request`,
      html: `
        <html>
          <body>
            <div
              style="
                font-size: 1.2rem;
                padding: 1rem 2rem;
                max-width: 30rem;
                margin: auto;
                font-family:
                  Helvetica Neue,
                  Arial,
                  sans-serif;
              "
            >
              <a href="https://members.streetsforall.org" target="_blank">
                <img
                  style="max-width: 50%; margin: auto; width: 15rem; display: block"
                  src="cid:logo"
                />
              </a>

              <p>Hi ${member.name},</p>
              <p>Use this button to log into your membership page.</p>

              <button
                style="
                  font-family:
                    Helvetica Neue,
                    Arial,
                    sans-serif;
                  font-size: 1.1rem;
                  padding: 1rem 1.5rem;
                  background-color: #0032ff;
                  border-color: #183963;
                  border-radius: 1rem;
                  margin: auto;
                  color: white;
                  display: block;
                  border: none;
                "
              >
                <a
                  target="_blank"
                  rel="noopener noreferrer"
                  style="cursor: pointer; color: white; text-decoration: none"
                  href="${process.env.ROOT_URL}/link/${verificationToken}"
                >
                  LOGIN
                </a>
              </button>

              <p>
                If the button does not work, try
                <a
                  target="_blank"
                  rel="noopener noreferrer"
                  href="${process.env.ROOT_URL}/link/${verificationToken}"
                  >this link</a
                >
                or reach out to membership@streetsforall.org. This link expires in 1
                day.
              </p>
              <br />

              <p>
                Thank you for supporting our ongoing advocacy,<br />
                Streets For All<br />
                🚎 🚲 👩🏻‍🦽🚶🏾🌳
              </p>
            </div>
          </body>
        </html>
      `,
      attachments: [
        {
          filename: 'members_club_logo.png',
          path: `https://members.streetsforall.org/members_club_logo.png`,
          cid: 'logo',
        },
      ],
    });

    childLogger.info(
      { customer_id: member.customer_id },
      'Login email successfully sent',
    );

    await recordEmail({
      date,
      type: 'login request',
      email,
      isSuccessful: true,
    });

    // Empty return to prevent user enumeration
    return;
  } catch (error) {
    childLogger.error(error);

    throw new Error(error);
  }
}

/**
 * Send email to gift card recipient
 * @param data.gifterName - Gift card sender name
 * @param data.gifteeName - Gift card recipient name
 * @param data.gifteeEmail - Gift card recipient email
 * @param data.promoCode - Gift card code
 * @param data.targetPaymentLink - Payment link where gift card can be used
 * @param logger - Instance used for logging
 * @returns
 */
async function sendGiftCardGifteeEmail(
  data: {
    gifterName: string;
    gifteeName: string;
    gifteeEmail: string;
    promoCode: string;
    targetPaymentLink: string;
    tier: number;
  },
  logger: Logger = defaultLogger,
) {
  // Create logger instance for request
  const childLogger = logger.child({ step: 'send_gift_card_giftee_email' });

  const {
    gifterName,
    gifteeName,
    gifteeEmail,
    promoCode,
    targetPaymentLink,
    tier,
  } = data;

  const date = new Date().toLocaleString('en-US');
  const tierName = getTierName(tier);

  try {
    await transporter.sendMail({
      from: `"Streets For All Membership" ${process.env.EMAIL_FROM}`,
      to: gifteeEmail,
      subject: `You received a subscription to the Streets For All Membership Club!`,
      html: `
        <html>
          <body>
            <div
              style="
                font-size: 1.2rem;
                padding: 1rem 2rem;
                max-width: 30rem;
                margin: auto;
                font-family:
                  Helvetica Neue,
                  Arial,
                  sans-serif;
              "
            >
              <a target="_blank" href="https://members.streetsforall.org/">
                <img
                  style="max-width: 50%; margin: auto; width: 15rem; display: block"
                  src="cid:logo"
                />
              </a>

              <p>Hi ${gifteeName},</p>

              <p>Welcome to the Streets For All Membership Club!</p>

              <p>You've been gifted this annual membership by ${gifterName}.</p>

              <p>This recurring contribution will directly help us continue our mission to make the streets of Los Angeles, San Francisco, and California safe for all modes of transportation.</p>

              <p>To access your perks, including merch, please start your membership at this link. It's good for one year. After that, it is a reoccurring donation you can choose to keep or cancel.</p>

              <button
                style="
                  font-family:
                    Helvetica Neue,
                    Arial,
                    sans-serif;
                  font-size: 1.1rem;
                  padding: 1rem 1.5rem;
                  background-color: #0032ff;
                  border-color: #183963;
                  border-radius: 1rem;
                  margin: auto;
                  color: white;
                  display: block;
                  border: none;
                "
              >
                <a
                  target="_blank"
                  rel="noopener noreferrer"
                  style="cursor: pointer; color: white; text-decoration: none"
                  href="${targetPaymentLink}?prefilled_promo_code=${promoCode}"
                >
                  Join
                </a>
              </button>

              <p>Having trouble with the button? Here is your one-time gift code:</p>

              <p>${promoCode}</p>

              <p>
                Thank you for supporting our ongoing advocacy,<br />
                - The Streets For All team<br />
                🚎 🚲 👩🏻‍🦽🚶🏾🌳
              </p>
            </div>
          </body>
        </html>
      `,
      attachments: [
        {
          filename: 'members_club_logo.png',
          path: `${process.env.ROOT_URL}/members_club_logo.png`,
          cid: 'logo',
        },
      ],
    });

    childLogger.info('Gift card email successfully sent');

    await recordEmail(
      {
        date,
        type: 'gift card giftee email',
        email: gifteeEmail,
        isSuccessful: true,
      },
      childLogger,
    );

    // Empty return to prevent user enumeration
    return;
  } catch (error) {
    childLogger.error(error);

    throw error;
  }
}

/**
 * Send email to gift card sender
 * @param data.gifterName - Gift card sender name
 * @param data.gifterEmail - Gift card sender email
 * @param data.gifteeName - Gift card recipient name
 * @param data.promoCode - Gift card code
 * @param data.targetPaymentLink - Payment link where gift card can be used
 * @param logger - Instance used for logging
 * @returns
 */
async function sendGiftCardGifterEmail(
  data: {
    gifterName: string;
    gifterEmail: string;
    gifteeName: string;
    promoCode: string;
    targetPaymentLink: string;
    tier: number;
  },
  logger: Logger = defaultLogger,
) {
  // Create logger instance for request
  const childLogger = logger.child({ step: 'send_gift_card_gifter_email' });

  const {
    gifterName,
    gifterEmail,
    gifteeName,
    promoCode,
    targetPaymentLink,
    tier,
  } = data;

  const date = new Date().toLocaleString('en-US');
  const tierName = getTierName(tier);

  try {
    await transporter.sendMail({
      from: `"Streets For All Membership" ${process.env.EMAIL_FROM}`,
      to: gifterEmail,
      subject: `Thanks for purchasing a gift card for the Streets For All Membership Club!`,
      html: `
        <html>
          <body>
            <div
              style="
                font-size: 1.2rem;
                padding: 1rem 2rem;
                max-width: 30rem;
                margin: auto;
                font-family:
                  Helvetica Neue,
                  Arial,
                  sans-serif;
              "
            >
              <a target="_blank" href="https://members.streetsforall.org/">
                <img
                  style="max-width: 50%; margin: auto; width: 15rem; display: block"
                  src="cid:logo"
                />
              </a>

              <p>Hi ${gifterName},</p>

              <p>Thank you for gifting someone a Streets for All Membership!</p>

              <p>This recurring contribution will directly help us continue our mission to make the streets of Los Angeles, San Francisco, and California safe for all modes of transportation.</p>

              <p>We've already sent the recipient a link to start their membership, but if they have any issues, they can use this one-time gift code:</p>

              <p>${promoCode}</p>

              <p>
                Thank you for supporting our ongoing advocacy,<br />
                - The Streets For All team<br />
                🚎 🚲 👩🏻‍🦽🚶🏾🌳
              </p>
            </div>
          </body>
        </html>
      `,
      attachments: [
        {
          filename: 'members_club_logo.png',
          path: `${process.env.ROOT_URL}/members_club_logo.png`,
          cid: 'logo',
        },
      ],
    });

    childLogger.info('Gift card email successfully sent');

    await recordEmail(
      {
        date,
        type: 'gift card gifter email',
        email: gifterEmail,
        isSuccessful: true,
      },
      childLogger,
    );

    // Empty return to prevent user enumeration
    return;
  } catch (error) {
    childLogger.error(error);

    throw error;
  }
}

export { sendWelcomeEmail, sendLoginEmail, sendGiftCardGifteeEmail, sendGiftCardGifterEmail };
