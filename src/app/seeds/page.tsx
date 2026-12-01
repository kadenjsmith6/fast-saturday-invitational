"use client";

import SeedsView from "@/components/SeedsView";
import { useEventData } from "@/lib/data";

export default function SeedsPage() {
  return <SeedsView d={useEventData()} />;
}
