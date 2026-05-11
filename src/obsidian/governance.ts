export enum OperationMode {
  ReadOnly = 'read-only',
  SuggestOnly = 'suggest-only',
  AssistedUpdate = 'assisted-update',
  FullyAutonomous = 'fully-autonomous'
}

export interface GovernanceSettings {
  mode: OperationMode;
  confidenceThreshold: number; // 0.0 to 1.0
  safeZones: string[]; // e.g. ['AI Generated/Workspace Maps/']
}

export interface GeneratedMetadata {
  source: string;
  sourceFiles: string[];
  confidence: number;
  relationshipSources: string[];
  reasoning?: string;
}

export class MemoryGovernanceLayer {
  private settings: GovernanceSettings;

  constructor(settings: GovernanceSettings) {
    this.settings = settings;
  }

  /**
   * Evaluates if an autonomous write action is permitted.
   */
  canWrite(targetPath: string, confidence: number): boolean {
    if (this.settings.mode === OperationMode.ReadOnly) {
      return false;
    }

    if (this.settings.mode === OperationMode.SuggestOnly) {
      // SuggestOnly never writes directly, it requires UI intervention.
      return false; 
    }

    if (this.settings.mode === OperationMode.AssistedUpdate && confidence < this.settings.confidenceThreshold) {
      // Too low confidence for assisted update
      return false;
    }

    // Fully Autonomous allows it, but MUST be in a safe zone.
    return this.isInSafeZone(targetPath);
  }

  private isInSafeZone(targetPath: string): boolean {
    // Normalize paths
    const normalizedTarget = targetPath.replace(/\\/g, '/');
    return this.settings.safeZones.some(zone => normalizedTarget.startsWith(zone));
  }

  /**
   * Generates the standard YAML frontmatter for AI generated notes.
   */
  generateFrontmatter(meta: GeneratedMetadata): string {
    const lines = [
      '---',
      'generated_by: Memory Bridge Engine',
      `generated_at: ${new Date().toISOString()}`,
      `source: "${meta.source}"`,
      'source_files:',
      ...(meta.sourceFiles || []).map(f => `  - "${f}"`),
      `confidence: ${meta.confidence.toFixed(2)}`,
      'relationship_sources:',
      ...(meta.relationshipSources || []).map(s => `  - "${s}"`),
      `reasoning: "${meta.reasoning || ''}"`,
      `last_updated: ${new Date().toISOString()}`,
      '---',
      ''
    ];
    return lines.join('\n');
  }
}
