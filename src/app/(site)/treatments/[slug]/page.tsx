import { One, oneMeta } from "@/components/pages/One";
import { treatments } from "@/content/treatments";

type Props = { params: Promise<{ slug: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => treatments.map((t) => ({ slug: t.slug }));
export const generateMetadata = async ({ params }: Props) => oneMeta("fa", (await params).slug);
export default async function Page({ params }: Props) { return <One lang="fa" slug={(await params).slug} />; }
