"use client";

import { ProfileLockGate } from "@/components/staff/profile-lock-gate";
import { StaffSelfProfilePage } from "@/components/staff/staff-self-profile-page";

export default function MyProfilePage() {
  return (
    <ProfileLockGate>
      <StaffSelfProfilePage />
    </ProfileLockGate>
  );
}
