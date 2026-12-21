import CategoryListing, { categoryMetadata, type ListingSearchParams } from "../../../components/shop/CategoryListing";

const SLUG = "ethnic-wear";

export const generateMetadata = () => categoryMetadata(SLUG);

export default async function EthnicWearPage({ searchParams }: { searchParams: Promise<ListingSearchParams> }) {
  return <CategoryListing slug={SLUG} searchParams={await searchParams} />;
}