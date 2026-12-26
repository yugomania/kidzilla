import {
  MIN_PASSWORD_LENGTH,
  MAX_PASSWORD_LENGTH,
  PASSWORD_POLICY_HINT,
  validatePasswordWithConfirmation,
} from "@/modules/identity";

export { MIN_PASSWORD_LENGTH, MAX_PASSWORD_LENGTH, PASSWORD_POLICY_HINT };

export interface RegistrationFormValues {
  email: string;
  password: string;
  confirmPassword: string;
}

export interface RegistrationFieldErrors {
  email?: string;
  password?: string;
  confirmPassword?: string;
  form?: string;
}

export interface RegistrationValidationResult {
  valid: boolean;
  normalizedEmail: string;
  errors: RegistrationFieldErrors;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateParentRegistration(
  values: RegistrationFormValues
): RegistrationValidationResult {
  const normalizedEmail = values.email.trim();
  const errors: RegistrationFieldErrors = {};

  if (!normalizedEmail) {
    errors.email = "Please enter your parent email address.";
  } else if (!EMAIL_PATTERN.test(normalizedEmail)) {
    errors.email = "Please enter a valid email address.";
  }

  const passwordErrors = validatePasswordWithConfirmation(
    values.password,
    values.confirmPassword
  );
  if (passwordErrors.password) {
    errors.password = passwordErrors.password;
  }
  if (passwordErrors.confirmPassword) {
    errors.confirmPassword = passwordErrors.confirmPassword;
  }

  return {
    valid: Object.keys(errors).length === 0,
    normalizedEmail,
    errors,
  };
}

export interface SignupSupabaseClientLike {
  auth: {
    signUp: (credentials: {
      email: string;
      password: string;
      options: { emailRedirectTo: string };
    }) => Promise<{
      data: {
        user: { id: string; email?: string | null } | null;
        session: unknown | null;
      };
      error: { message: string } | null;
    }>;
  };
  from: (table: string) => {
    upsert: (
      values: { id: string; email: string; role: string },
      options: { onConflict: string; ignoreDuplicates: boolean }
    ) => PromiseLike<unknown>;
  };
}

export type RegistrationSubmissionResult =
  | { status: "ignored" }
  | { status: "validation_error"; errors: RegistrationFieldErrors }
  | { status: "authenticated"; redirectTo: "/onboarding/consent" }
  | { status: "verification_sent"; message: string }
  | { status: "error"; message: string };

export async function submitParentRegistration(params: {
  values: RegistrationFormValues;
  origin: string;
  supabase: SignupSupabaseClientLike;
  isSubmitting: boolean;
}): Promise<RegistrationSubmissionResult> {
  if (params.isSubmitting) {
    return { status: "ignored" };
  }

  const validation = validateParentRegistration(params.values);
  if (!validation.valid) {
    return { status: "validation_error", errors: validation.errors };
  }

  try {
    const emailRedirectTo = `${params.origin}/auth/callback`;
    const { data, error } = await params.supabase.auth.signUp({
      email: validation.normalizedEmail,
      password: params.values.password,
      options: {
        emailRedirectTo,
      },
    });

    if (error) {
      return { status: "error", message: error.message };
    }

    if (data.session && data.user) {
      await params.supabase.from("parents").upsert(
        {
          id: data.user.id,
          email: data.user.email ?? validation.normalizedEmail,
          role: "parent",
        },
        { onConflict: "id", ignoreDuplicates: true }
      );
      return { status: "authenticated", redirectTo: "/onboarding/consent" };
    }

    return {
      status: "verification_sent",
      message:
        "Verification email sent. Open the confirmation link in your inbox to verify and continue.",
    };
  } catch {
    return {
      status: "error",
      message: "Unable to connect right now. Check your connection and try again.",
    };
  }
}
