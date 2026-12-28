import { Book, bookMeta, type Query } from "@/components/pages/Book";

export const generateMetadata = () => bookMeta("en");
export default function Page({ searchParams }: { searchParams: Query }) { return <Book lang="en" query={searchParams} />; }
