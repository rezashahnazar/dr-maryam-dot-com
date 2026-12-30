"use client";

import { Sorry, type Trouble } from "@/components/Sorry";

export default function Broken(x: Trouble) { return <Sorry lang="en" {...x} />; }
