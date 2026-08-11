import { toast } from "svelte-sonner"

export { toast }

export type ToastActionResult = { message: string; redirectTo?: string }

export function toastAction<T extends ToastActionResult>(
  promise: Promise<T>,
  messages: {
    loading: string
    success?: string | ((data: T) => string)
    error?: string | ((err: unknown) => string)
  },
) {
  toast.promise(promise, {
    loading: messages.loading,
    success: (data) =>
      typeof messages.success === "function"
        ? messages.success(data)
        : (messages.success ?? data.message),
    error: (err) =>
      typeof messages.error === "function"
        ? messages.error(err)
        : (messages.error ?? (err instanceof Error ? err.message : "Something went wrong.")),
  })
  return promise
}
