import CategoryListing, { categoryMetadata, type ListingSearchParams } from "../../../components/shop/CategoryListing";

const SLUG = "bridal-collection";

export const generateMetadata = () => categoryMetadata(SLUG);

export default async function BridalCollectionPage({ searchParams }: { searchParams: Promise<ListingSearchParams> }) {
  return <CategoryListing slug={SLUG} searchParams={await searchParams} />;
}