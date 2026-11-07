import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { authService } from "@/services/authService";
import { useDemo } from "@/store/demoStore";

export function useLogout() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const logout = async () => {
    if (busy) return;
    setBusy(true);
    await queryClient.cancelQueries();
    queryClient.clear();
    toast.dismiss();
    // Hide protected content and suspend its login redirect while logout owns navigation.
    useDemo.setState({ ready: false });
    try { await authService.signOut(); }
    catch { toast.error("Signed out here, but the server could not be reached."); }
    finally {
      try { await navigate({ to: "/", replace: true }); }
      finally { useDemo.setState({ ready: true }); setBusy(false); }
    }
  };
  return { logout, busy };
}