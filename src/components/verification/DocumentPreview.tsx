import { useEffect, useRef, useState } from "react";
import { Eye, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { verificationService } from "@/services/verificationService";

export function DocumentPreview({ id, label }: { id: string; label: string }) {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<{ url: string; mime: string } | null>(null);
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  useEffect(() => () => { generation.current++; }, []);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);
  async function load() {
    const request = ++generation.current; setBusy(true); setError("");
    try { const result = await verificationService.preview(id); if (request === generation.current) setPreview(result); else URL.revokeObjectURL(result.url); }
    catch (e) { if (request === generation.current) setError(e instanceof Error ? e.message : "Could not open document."); }
    finally { if (request === generation.current) setBusy(false); }
  }
  return <>
    <Button variant="outline" size="sm" onClick={() => { setOpen(true); void load(); }}><Eye />{label}</Button>
    <Dialog open={open} onOpenChange={value => { setOpen(value); if (!value) { generation.current++; setPreview(null); setBusy(false); } }}>
      <DialogContent className="max-w-3xl"><DialogHeader><DialogTitle>{label}</DialogTitle></DialogHeader>
        {busy ? <div role="status" className="flex h-40 items-center justify-center gap-2"><LoaderCircle className="animate-spin" />Opening document…</div>
          : error ? <div role="alert"><p className="text-destructive">{error}</p><Button variant="outline" onClick={() => void load()}>Try again</Button></div>
          : preview && (preview.mime === "application/pdf" ? <iframe title={label} src={preview.url} className="h-[65vh] w-full" /> : <img src={preview.url} alt={label} className="max-h-[65vh] w-full object-contain" />)}
      </DialogContent>
    </Dialog>
  </>;
}