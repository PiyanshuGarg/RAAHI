import { api } from "@/lib/api";
import { config } from "@/lib/config";
import type { ListQuery, Paged } from "@/services/adminService";
import { signalNotificationsChanged } from "@/services/notificationService";

export type VerificationStatus = "not_submitted" | "pending" | "approved" | "rejected";
export interface VerificationVehicle { make: string; model: string; color: string; year: number; plate: string; seats: number }
export interface VerificationRevision {
  number: number; licence: string; rc: string; vehicle: VerificationVehicle; submittedAt: string;
  status: VerificationStatus; reviewedAt: string | null; reviewedBy: string | null; rejectionReason: string | null;
}
export interface VerificationApplication {
  id: string | null; status: VerificationStatus; revisions: VerificationRevision[];
  driver?: { id: string; name: string; email: string; phone: string | null };
}
export interface AuditEntry { id: string; actor: { id: string; name: string } | null; action: string; target: string; createdAt: string; metadata: { revision?: number; documentKind?: string; reason?: string } }
export const DOCUMENT_LIMIT = 5 * 1024 * 1024;
function real() { if (config.useMock) throw new Error("Driver verification requires the RAAHI server. No demo verification is available."); }
function query(q: ListQuery) { const p = new URLSearchParams(); for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== "") p.set(k, String(v)); return p.toString(); }
export function validateUpload(file: File) {
  if (!file.size || file.size > DOCUMENT_LIMIT) throw new Error("Each document must be between 1 byte and 5 MiB.");
  if (!["application/pdf", "image/jpeg", "image/png"].includes(file.type)) throw new Error("Choose a PDF, JPG or PNG document.");
}
export const verificationService = {
  async mine() { real(); return (await api<{ verification: VerificationApplication }>("/driver-verification")).verification; },
  async upload(kind: "licence" | "rc", file: File) {
    real(); validateUpload(file);
    return (await api<{ document: { id: string; mime: string; size: number } }>(`/driver-verification/documents/${kind}`, { method: "POST", body: file, headers: { "Content-Type": "application/octet-stream" } })).document;
  },
  async submit(licence: string, rc: string, vehicle: VerificationVehicle) {
    real(); const result = await api<{ verification: VerificationApplication }>("/driver-verification/submit", { method: "POST", json: { licence, rc, vehicle } });
    signalNotificationsChanged(); return result.verification;
  },
  async list(q: ListQuery): Promise<Paged<VerificationApplication & { id: string }>> { real(); return api(`/admin/verifications?${query(q)}`); },
  async review(id: string, revision: number, decision: "approved" | "rejected", reason: string) {
    real(); return api<{ verification: VerificationApplication }>(`/admin/verifications/${id}/review`, { method: "POST", json: { revision, decision, reason } });
  },
  async logs(q: ListQuery): Promise<Paged<AuditEntry>> { real(); return api(`/admin/audit-logs?${query(q)}`); },
  async preview(id: string): Promise<{ url: string; mime: string }> {
    real(); const { token } = await api<{ token: string }>(`/verification-documents/${id}/access`, { method: "POST" });
    const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const res = await fetch(`${config.apiBaseUrl}/verification-documents/${id}/content?access=${encodeURIComponent(token)}`, { credentials: "include", signal: controller.signal });
      if (!res.ok) throw new Error("Document access expired or is not allowed. Try again.");
      const blob = await res.blob(); return { url: URL.createObjectURL(blob), mime: blob.type };
    } finally { clearTimeout(timer); }
  },
};