"use client";

import React from "react";
import { useParams } from "next/navigation";
import PojaXProfileView from "@/components/PojaXProfileView";

export default function UserProfileRoutePage() {
  const params = useParams<{ userId: string }>();
  const target = typeof params?.userId === "string" ? params.userId : "";

  return <PojaXProfileView requestedUserIdOrHandle={target} />;
}