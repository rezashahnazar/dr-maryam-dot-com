"use client";

import { SorryClinic, type Trouble } from "@/components/Sorry";
import "@/app/clinic/clinic.css";

export default function Broken(x: Trouble) { return <div className="cl"><SorryClinic {...x} /></div>; }
