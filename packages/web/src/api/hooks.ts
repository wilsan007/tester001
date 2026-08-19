import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useI18n } from '../i18n/I18nProvider.js';
import { useSession } from '../store/session.js';
import { apiRequest } from './client.js';
import type {
  ActionDetailResponse,
  ActionSummary,
  AuditReadinessResponse,
  EmployeeDashboard,
  GuidanceResponse,
  LoginResponse,
  ProgrammeResponse,
  QualityDashboard,
  SubmitStepResponse,
  WorkflowsResponse,
} from './types.js';

/**
 * Accès aux données.
 *
 * La langue fait partie de la clé de cache : changer de langue relance les
 * requêtes et rafraîchit tous les libellés servis par l'API.
 */
function useApiContext() {
  const { locale } = useI18n();
  const token = useSession((state) => state.token);
  return { locale, token };
}

export function useLogin() {
  const { locale } = useI18n();
  const signIn = useSession((state) => state.signIn);
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (credentials: { email: string; password: string }) =>
      apiRequest<LoginResponse>('/auth/login', { method: 'POST', body: credentials, locale }),
    onSuccess: (data) => {
      signIn(data.token, data.user);
      void queryClient.invalidateQueries();
    },
  });
}

export function useAssignedActions(): UseQueryResult<{ actions: ActionSummary[] }> {
  const { locale, token } = useApiContext();
  return useQuery({
    queryKey: ['actions', 'assigned', locale],
    queryFn: () => apiRequest<{ actions: ActionSummary[] }>('/actions/assigned', { locale, token }),
    enabled: Boolean(token),
  });
}

export function useActionDetail(actionId: string | undefined) {
  const { locale, token } = useApiContext();
  return useQuery({
    queryKey: ['action', actionId, locale],
    queryFn: () => apiRequest<ActionDetailResponse>(`/actions/${actionId}`, { locale, token }),
    enabled: Boolean(token && actionId),
  });
}

export function useStartAction(actionId: string) {
  const { locale, token } = useApiContext();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiRequest<{ action: ActionSummary }>(`/actions/${actionId}/start`, {
        method: 'POST',
        locale,
        token,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['action', actionId] }),
  });
}

export function useSubmitStep(actionId: string) {
  const { locale, token } = useApiContext();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      stepId: string;
      value?: string | null;
      justification?: string | null;
      fileId?: string | null;
    }) =>
      apiRequest<SubmitStepResponse>(`/actions/${actionId}/steps/${input.stepId}/submit`, {
        method: 'POST',
        body: { value: input.value, justification: input.justification, fileId: input.fileId },
        locale,
        token,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['action', actionId] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useSubmitAction(actionId: string) {
  const { locale, token } = useApiContext();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiRequest<{ action: ActionSummary }>(`/actions/${actionId}/submit`, {
        method: 'POST',
        locale,
        token,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['action', actionId] });
      void queryClient.invalidateQueries({ queryKey: ['actions'] });
    },
  });
}

export function useApproveAction(actionId: string) {
  const { locale, token } = useApiContext();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { decision: 'approuve' | 'rejete'; comment?: string }) =>
      apiRequest<{ action: ActionSummary }>(`/actions/${actionId}/approve`, {
        method: 'POST',
        body: input,
        locale,
        token,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['action', actionId] }),
  });
}

export function useResolveException(actionId: string) {
  const { locale, token } = useApiContext();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { resolution: string }) =>
      apiRequest<{ action: ActionSummary }>(`/actions/${actionId}/exception`, {
        method: 'POST',
        body: input,
        locale,
        token,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['action', actionId] }),
  });
}

export function useGuidance(actionId: string) {
  const { locale, token } = useApiContext();
  return useMutation({
    mutationFn: (stepId: string) =>
      apiRequest<GuidanceResponse>('/ai/guidance', {
        method: 'POST',
        body: { actionId, stepId },
        locale,
        token,
      }),
  });
}

export function useValidateGuidance(actionId: string) {
  const { locale, token } = useApiContext();
  return useMutation({
    mutationFn: (stepId: string) =>
      apiRequest<GuidanceResponse>('/ai/guidance/validate', {
        method: 'POST',
        body: { actionId, stepId },
        locale,
        token,
      }),
  });
}

export function useRegisterFile() {
  const { locale, token } = useApiContext();
  return useMutation({
    mutationFn: (file: File) =>
      apiRequest<{ file: { id: string; checksum: string } }>('/files', {
        method: 'POST',
        body: {
          bucket: 'evidence',
          objectKey: `${Date.now()}-${file.name}`,
          mimeType: file.type || 'application/octet-stream',
          sizeBytes: Math.max(file.size, 1),
        },
        locale,
        token,
      }),
  });
}

export function useEmployeeDashboard() {
  const { locale, token } = useApiContext();
  return useQuery({
    queryKey: ['dashboard', 'employee', locale],
    queryFn: () => apiRequest<EmployeeDashboard>('/dashboard/employee', { locale, token }),
    enabled: Boolean(token),
  });
}

export function useQualityDashboard(enabled: boolean) {
  const { locale, token } = useApiContext();
  return useQuery({
    queryKey: ['dashboard', 'quality', locale],
    queryFn: () => apiRequest<QualityDashboard>('/dashboard/quality', { locale, token }),
    enabled: Boolean(token) && enabled,
  });
}

export function useAuditReadiness(enabled: boolean) {
  const { locale, token } = useApiContext();
  return useQuery({
    queryKey: ['dashboard', 'audit-readiness', locale],
    queryFn: () => apiRequest<AuditReadinessResponse>('/dashboard/audit-readiness', { locale, token }),
    enabled: Boolean(token) && enabled,
  });
}

export function useWorkflows() {
  const { locale, token } = useApiContext();
  return useQuery({
    queryKey: ['workflows', locale],
    queryFn: () => apiRequest<WorkflowsResponse>('/workflows', { locale, token }),
    enabled: Boolean(token),
  });
}

export function useProgramme() {
  const { locale, token } = useApiContext();
  return useQuery({
    queryKey: ['programme', locale],
    queryFn: () => apiRequest<ProgrammeResponse>('/programme', { locale, token }),
    enabled: Boolean(token),
    retry: false,
  });
}
