export const MIN_PASSWORD_LENGTH = 15;
export const MAX_PASSWORD_LENGTH = 128;

export const PASSWORD_POLICY_HINT =
  "Use at least 15 characters — a memorable passphrase with spaces works great.";

export interface PasswordValidationErrors {
  password?: string;
  confirmPassword?: string;
}

/**
 * Validates a new password for parent registration or password reset.
 * Spaces are permitted and counted to encourage memorable passphrases.
 * Never logs or exposes the password value.
 */
export function validateNewPassword(password: string): string | null {
  if (typeof password !== "string" || password.length === 0) {
    return "Please choose a password.";
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters. Passphrases with spaces are welcome.`;
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return `Password must be ${MAX_PASSWORD_LENGTH} characters or fewer.`;
  }
  return null;
}

/**
 * Validates a new password and its confirmation entry together.
 * Never logs or exposes either value.
 */
export function validatePasswordWithConfirmation(
  password: string,
  confirmPassword: string
): PasswordValidationErrors {
  const errors: PasswordValidationErrors = {};
  const passwordError = validateNewPassword(password);
  if (passwordError) {
    errors.password = passwordError;
  }

  if (typeof confirmPassword !== "string" || confirmPassword.length === 0) {
    errors.confirmPassword = "Please confirm your password.";
  } else if (password !== confirmPassword) {
    errors.confirmPassword =
      "Passwords do not match. Please enter the same password in both fields.";
  }

  return errors;
}
