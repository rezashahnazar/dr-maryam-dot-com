import { One, oneMeta } from "@/components/pages/One";
import { treatments } from "@/content/treatments";

type Props = { params: Promise<{ slug: string }> };
// An unknown name is rendered, so that its "not found" is in English. Refused earlier, it would get the Persian one.
export const dynamicParams = true;
export const generateStaticParams = () => treatments.map((t) => ({ slug: t.slug }));
export const generateMetadata = async ({ params }: Props) => oneMeta("en", (await params).slug);
export default async function Page({ params }: Props) { return <One lang="en" slug={(await params).slug} />; }
