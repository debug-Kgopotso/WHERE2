import type { Metadata } from "next";
import { Container } from "@/components/ui/container";
import { MonoLabel } from "@/components/ui/mono-label";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What WHERE2 stores about your account, location, and events.",
};

export default function PrivacyPage() {
  return (
    <Container className="max-w-2xl py-16">
      <MonoLabel>WHERE2</MonoLabel>
      <h1 className="mt-3 font-display text-5xl font-black tracking-[-0.04em]">Privacy</h1>
      <div className="mt-8 space-y-5 text-[15px] leading-relaxed text-ink-muted">
        <p>WHERE2 shows events around you in South Africa. You can browse without an account.</p>
        <p>
          An account stores the email and password you choose. Sign-in is handled by Supabase. You can
          change the password from the site. Deleting your account removes that sign-in.
        </p>
        <p>
          If you use your current location, the app sends that point to WHERE2 so it can name the suburb
          and list nearby events. You can search for a suburb instead. WHERE2 does not sell location data.
        </p>
        <p>
          Events you post, including photos and the place you choose, are shown to people browsing WHERE2.
        </p>
        <p>WHERE2 does not sell personal information.</p>
      </div>
    </Container>
  );
}
