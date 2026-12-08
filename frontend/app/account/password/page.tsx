import type { Metadata } from "next";
import { PasswordForm } from "@/components/auth/password-form";
import { Container } from "@/components/ui/container";

export const metadata: Metadata = {
  title: "Change password",
  robots: { index: false, follow: false },
};

export default function PasswordPage() {
  return (
    <Container className="flex min-h-[80vh] items-center justify-center py-20">
      <PasswordForm />
    </Container>
  );
}
