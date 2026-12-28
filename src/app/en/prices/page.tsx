import { PriceList, pricesMeta } from "@/components/pages/PriceList";

export const generateMetadata = () => pricesMeta("en");
export default function Page() { return <PriceList lang="en" />; }
