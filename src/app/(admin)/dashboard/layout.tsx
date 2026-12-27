import { AdminShell } from "@/components/admin/layout/AdminShell";
import { AdminGuard } from "@/components/admin/layout/AdminGuard";

export const instant = false;

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <AdminGuard>
      <AdminShell>{children}</AdminShell>
    </AdminGuard>
  );
}
