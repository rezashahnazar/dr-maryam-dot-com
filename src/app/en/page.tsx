import { Home, homeMeta } from "@/components/pages/Home";

export const generateMetadata = () => homeMeta("en");
export default function Page() { return <Home lang="en" />; }
