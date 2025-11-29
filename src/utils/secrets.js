// src/utils/secrets.js
// Secret detection utilities. Scans staged file contents for common secrets
// Returns an array of issue objects to be merged with AI issues

const SECRET_PATTERNS = [
  // Generic API keys and tokens
  { name: 'Generic API Key', regex: /api[_-]?key\s*[:=]\s*['\"]?[A-Za-z0-9-_]{16,}['\"]?/i, severity: 'critical' },
  { name: 'Bearer Token', regex: /bearer\s+[A-Za-z0-9-_\.]+/i, severity: 'high' },
  { name: 'Password in Code', regex: /pass(word)?\s*[:=]\s*['\"][^'\"]{4,}['\"]/i, severity: 'critical' },
  { name: 'Basic Auth', regex: /basic\s+[A-Za-z0-9+\/=]+/i, severity: 'high' },
  
  // AWS
  { name: 'AWS Access Key ID', regex: /AKIA[0-9A-Z]{16}/, severity: 'critical' },
  { name: 'AWS Secret Access Key', regex: /(?:aws)?_?secret\s*(?:access)?\s*key\s*[:=]\s*['\"][A-Za-z0-9/+=]{30,}['\"]/i, severity: 'critical' },
  
  // Google API key
  { name: 'Google API Key', regex: /AIza[0-9A-Za-z\-_]{35}/, severity: 'high' },
  
  // Private keys
  { name: 'Private Key (BEGIN RSA)', regex: /-----BEGIN (RSA|DSA|EC) PRIVATE KEY-----[\s\S]*?-----END \1 PRIVATE KEY-----/m, severity: 'critical' },
  { name: 'SSH Private Key', regex: /-----BEGIN OPENSSH PRIVATE KEY-----[\s\S]*?-----END OPENSSH PRIVATE KEY-----/m, severity: 'critical' },
  { name: 'Generic Private Key', regex: /-----BEGIN PRIVATE KEY-----[\s\S]*?-----END PRIVATE KEY-----/m, severity: 'critical' },
  
  // JWT
  { name: 'JWT', regex: /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/, severity: 'high' },
  
  // Database URLs
  { name: 'Database URL', regex: /(postgres|mysql|mongodb|mariadb):\/\/[A-Za-z0-9_:.-]+@/i, severity: 'critical' },
  
  // Stripe keys
  { name: 'Stripe Secret Key', regex: /sk_live_[0-9a-zA-Z]{24,}/, severity: 'critical' },
  { name: 'Stripe Publishable Key', regex: /pk_live_[0-9a-zA-Z]{24,}/, severity: 'high' },
  
  // Slack tokens
  { name: 'Slack Token', regex: /xox[baprs]-[0-9A-Za-z-]{10,}/, severity: 'high' },
  // GitHub tokens
  { name: 'GitHub Token', regex: /ghp_[A-Za-z0-9]{20,}/, severity: 'high' },
];

/**
 * Scan content for secrets; return array of issue objects
 */
export function detectSecretsInContent(content, filePath) {
  const issues = [];
  if (!content) return issues;

  const lines = content.split(/\r?\n/);
  SECRET_PATTERNS.forEach(({ name, regex, severity }) => {
    lines.forEach((line, idx) => {
      if (regex.test(line)) {
        issues.push({
          type: 'secret',
          severity: severity || 'critical',
          title: `Potential secret detected: ${name}`,
          file: filePath,
          line: idx + 1,
          explanation: `This line appears to contain ${name}. Committing secrets can lead to breaches.`,
          suggestion: 'Remove the secret, rotate the credentials, and use environment variables or a secrets manager.'
        });
      }
    });
  });

  return issues;
}
