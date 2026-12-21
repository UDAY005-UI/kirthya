import CategoryListing, { categoryMetadata, type ListingSearchParams } from "../../../components/shop/CategoryListing";

const SLUG = "signature-collection";

export const generateMetadata = () => categoryMetadata(SLUG);

export default async function SignatureCollectionPage({ searchParams }: { searchParams: Promise<ListingSearchParams> }) {
  return <CategoryListing slug={SLUG} searchParams={await searchParams} />;
}