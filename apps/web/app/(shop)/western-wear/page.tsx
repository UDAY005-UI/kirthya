import CategoryListing, { categoryMetadata, type ListingSearchParams } from "../../../components/shop/CategoryListing";

const SLUG = "western-wear";

export const generateMetadata = () => categoryMetadata(SLUG);

export default async function WesternWearPage({ searchParams }: { searchParams: Promise<ListingSearchParams> }) {
  return <CategoryListing slug={SLUG} searchParams={await searchParams} />;
}