import { Home, homeMeta } from "@/components/pages/Home";

export const generateMetadata = () => homeMeta("fa");
export default function Page() { return <Home lang="fa" />; }
