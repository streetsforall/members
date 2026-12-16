import StripePricingTable from '../../components/StripePricingTable';

const giftCardPricingTableId = process.env.STRIPE_GIFT_CARD_PRICING_TABLE_ID as string;

export default function Page() {
  return (
    <div>
      <StripePricingTable pricingTableId={giftCardPricingTableId} />
    </div>
  );
}
