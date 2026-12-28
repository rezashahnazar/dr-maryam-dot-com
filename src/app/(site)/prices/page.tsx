import { PriceList, pricesMeta } from "@/components/pages/PriceList";

export const generateMetadata = () => pricesMeta("fa");
export default function Page() { return <PriceList lang="fa" />; }
