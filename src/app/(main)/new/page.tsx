import StripePricingTable from '../../components/StripePricingTable';

const subscriptionPricingTableId = process.env.STRIPE_SUBSCRIPTION_PRICING_TABLE_ID as string;

export default function Page() {
  return (
    <div>
      <StripePricingTable pricingTableId={subscriptionPricingTableId} />
    </div>
  );
}
