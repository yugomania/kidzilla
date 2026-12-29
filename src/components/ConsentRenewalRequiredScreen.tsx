"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card } from "@/components/design";
import { LockIcon } from "@/components/icons";
import ParentGateModal from "@/components/ParentGateModal";
import { CURRENT_CONSENT_VERSION,CONSENT_REVIEW_PENDING_DISPLAY } from "@/modules/identity";

export interface ConsentRenewalRequiredScreenProps {
  requiredVersion?: string;
  isPreview?: boolean;
}

/**
 * Safe recovery screen shown when Child Mode is active but the parent's consent
 * is missing, outdated, or revoked. Keeps Child Mode locked behind Parent Gate
 * until a grown-up unlocks Parent Mode to renew consent.
 */
export default function ConsentRenewalRequiredScreen({
  requiredVersion = CURRENT_CONSENT_VERSION,
  isPreview = false,
}: ConsentRenewalRequiredScreenProps) {
  const router = useRouter();
  const reviewPending=requiredVersion===CONSENT_REVIEW_PENDING_DISPLAY;
  const gateTitle=reviewPending?"Parent Unlock for Family Hub":"Parent Unlock to Renew Consent";
  const [isGateOpen, setIsGateOpen] = useState(false);
  const [previewUnlocked, setPreviewUnlocked] = useState(false);

  const handleUnlockSuccess = () => {
    setIsGateOpen(false);
    if (isPreview) {
      setPreviewUnlocked(true);
      return;
    }
    router.push(reviewPending?"/family":"/onboarding/consent");
    router.refresh();
  };

  return (
    <div className="min-h-screen w-full bg-cream flex items-center justify-center p-6">
      <Card variant="gold-tint" className="w-full max-w-xl space-y-5">
        <div className="w-14 h-14 rounded-md bg-paper border-2 border-deep-purple flex items-center justify-center">
          <LockIcon size={28} className="text-deep-purple" />
        </div>

        <div className="space-y-2">
          <h1 className="font-heading text-h1 text-deep-purple leading-tight">
            {reviewPending?"Learning is paused":"Ask a grown-up to renew permission"}
          </h1>
          <p className="font-body text-lesson text-ink max-w-[54ch]">
            {reviewPending?"Kidzilla is still completing its learning safety review. Ask a grown-up to return to Family Hub.":"Before learning can continue, a parent or guardian needs to review and accept the latest Kidzilla parental consent ("+requiredVersion+")."}
          </p>
        </div>

        {previewUnlocked && <p role="status" className="font-body text-body">Parent Gate passed in preview; no session changed.</p>}
        <Button
          type="button"
          variant="primary"
          size="main"
          icon={<LockIcon size={20} />}
          onClick={() => setIsGateOpen(true)}
        >
          {gateTitle}
        </Button>
      </Card>

      <ParentGateModal
        isOpen={isGateOpen}
        previewOnly={isPreview}
        onSuccess={handleUnlockSuccess}
        onCancel={() => setIsGateOpen(false)}
        title={gateTitle}
      />
    </div>
  );
}
