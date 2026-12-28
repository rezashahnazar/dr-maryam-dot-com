import { AllTreatments, treatmentsMeta } from "@/components/pages/Treatments";

export const metadata = treatmentsMeta("en");
export default function Page() { return <AllTreatments lang="en" />; }
