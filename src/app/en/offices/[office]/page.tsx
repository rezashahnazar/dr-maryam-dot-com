import { Office, officeMeta } from "@/components/pages/Office";
import { officeIds } from "@/content/practice";

type Props = { params: Promise<{ office: string }> };
// An unknown name is rendered, so that its "not found" is in English. Refused earlier, it would get the Persian one.
export const dynamicParams = true;
export const generateStaticParams = () => officeIds.map((office) => ({ office }));
export const generateMetadata = async ({ params }: Props) => officeMeta("en", (await params).office);
export default async function Page({ params }: Props) { return <Office lang="en" office={(await params).office} />; }
