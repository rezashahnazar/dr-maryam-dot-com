import { Book, bookMeta, type Query } from "@/components/pages/Book";

export const generateMetadata = () => bookMeta("fa");
export default function Page({ searchParams }: { searchParams: Query }) { return <Book lang="fa" query={searchParams} />; }
