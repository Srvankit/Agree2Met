export declare const SECRET_KEYS: string[];
export declare function generate64ByteHexSecret(): string;
export declare function generateSecretBundle(): Record<string, string>;
export declare function applySecretsToEnvContent(
  templateContent: string,
  secrets: Record<string, string>,
): string;
export declare function writeSecretsEnvFile(options: {
  outPath: string;
  templatePath?: string;
  force?: boolean;
  rotateOnly?: boolean;
  keysToRotate?: string[];
}): { outPath: string; updatedKeys: string[] };
