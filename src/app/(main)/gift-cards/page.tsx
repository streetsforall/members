import StripePricingTable from '../../components/StripePricingTable';

const giftCardPricingTableId = process.env.STRIPE_GIFT_CARD_PRICING_TABLE_ID as string;

export default function Page() {
  return (
    <div>
      <div className="gift_page">
      <img src="/gift.png" alt="" />
      <h1>Give the gift of a Streets for All Membership! 🎁</h1>
      <p>One full year of membership at any tier, with all the perks! At checkout, you specify a name and email for the recipient and they will be sent a link to start their SFA membership. We'll send you a copy too.</p>
      </div>
      <StripePricingTable pricingTableId={giftCardPricingTableId} />
    </div>
  );
}
