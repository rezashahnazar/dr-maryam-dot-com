import { Office, officeMeta } from "@/components/pages/Office";
import { officeIds } from "@/content/practice";

type Props = { params: Promise<{ office: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => officeIds.map((office) => ({ office }));
export const generateMetadata = async ({ params }: Props) => officeMeta("fa", (await params).office);
export default async function Page({ params }: Props) { return <Office lang="fa" office={(await params).office} />; }
