import fs from 'fs';
import path from 'path';
import YAML from 'yaml';

export function loadOpenApiDocument(): Record<string, unknown> {
  const file = fs.readFileSync(path.join(__dirname, 'openapi.yaml'), 'utf8');
  return YAML.parse(file) as Record<string, unknown>;
}
