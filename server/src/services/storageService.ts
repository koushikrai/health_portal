import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { BlobServiceClient, ContainerClient } from '@azure/storage-blob';

export interface FileStorageResult {
  fileName: string;
  fileUrl: string;
  sizeBytes: number;
  provider: 'azure-blob' | 'local-disk';
}

export class StorageService {
  private static uploadBaseDir = path.join(__dirname, '../../uploads/reports');
  private static containerClient: ContainerClient | null = null;
  private static containerReady = false;

  static isAzureEnabled(): boolean {
    return Boolean(process.env.AZURE_STORAGE_CONNECTION_STRING && process.env.AZURE_STORAGE_CONNECTION_STRING.trim());
  }

  private static async getContainerClient(): Promise<ContainerClient | null> {
    if (!this.isAzureEnabled()) return null;

    if (!this.containerClient) {
      const connStr = process.env.AZURE_STORAGE_CONNECTION_STRING!.trim();
      const containerName = (process.env.AZURE_STORAGE_CONTAINER || 'medical-reports').trim();
      const blobServiceClient = BlobServiceClient.fromConnectionString(connStr);
      this.containerClient = blobServiceClient.getContainerClient(containerName);
    }

    if (!this.containerReady) {
      // Private container (no public blob access — all downloads authenticated via backend API)
      await this.containerClient.createIfNotExists();
      this.containerReady = true;
    }

    return this.containerClient;
  }

  private static ensureUploadDir() {
    if (!fs.existsSync(this.uploadBaseDir)) {
      fs.mkdirSync(this.uploadBaseDir, { recursive: true });
    }
  }

  static getFilePath(fileNameOrUrl: string): string {
    const filename = path.basename(fileNameOrUrl);
    return path.join(this.uploadBaseDir, filename);
  }

  static async fileExists(fileNameOrUrl: string): Promise<boolean> {
    const filename = path.basename(fileNameOrUrl);
    const container = await this.getContainerClient();
    if (container) {
      try {
        const existsInBlob = await container.getBlockBlobClient(filename).exists();
        if (existsInBlob) return true;
      } catch (err) {
        console.warn('[StorageService] Azure Blob exists check error:', err);
      }
    }
    return fs.existsSync(this.getFilePath(filename));
  }

  static async getReadStream(fileNameOrUrl: string): Promise<NodeJS.ReadableStream> {
    const filename = path.basename(fileNameOrUrl);
    const container = await this.getContainerClient();
    if (container) {
      const blobClient = container.getBlockBlobClient(filename);
      if (await blobClient.exists()) {
        const downloadRes = await blobClient.download(0);
        if (downloadRes.readableStreamBody) {
          return downloadRes.readableStreamBody;
        }
      }
    }
    return fs.createReadStream(this.getFilePath(filename));
  }

  static async getBuffer(fileNameOrUrl: string): Promise<Buffer> {
    const filename = path.basename(fileNameOrUrl);
    const container = await this.getContainerClient();
    if (container) {
      const blobClient = container.getBlockBlobClient(filename);
      if (await blobClient.exists()) {
        return await blobClient.downloadToBuffer();
      }
    }
    return fs.promises.readFile(this.getFilePath(filename));
  }

  static async saveFile(originalName: string, buffer: Buffer): Promise<FileStorageResult> {
    const ext = path.extname(originalName).toLowerCase() === '.pdf' ? '.pdf' : '.pdf';
    const base = path
      .basename(originalName, path.extname(originalName))
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 60);
    const rand = crypto.randomUUID().slice(0, 8);
    const fileName = `${base}_${Date.now()}_${rand}${ext}`;

    const container = await this.getContainerClient();
    if (container) {
      const blockBlobClient = container.getBlockBlobClient(fileName);
      await blockBlobClient.uploadData(buffer, {
        blobHTTPHeaders: {
          blobContentType: 'application/pdf',
          blobContentDisposition: `inline; filename="${fileName}"`
        }
      });

      return {
        fileName,
        fileUrl: `/uploads/reports/${fileName}`,
        sizeBytes: buffer.length,
        provider: 'azure-blob'
      };
    }

    this.ensureUploadDir();
    const destination = path.join(this.uploadBaseDir, fileName);
    await fs.promises.writeFile(destination, buffer);

    return {
      fileName,
      fileUrl: `/uploads/reports/${fileName}`,
      sizeBytes: buffer.length,
      provider: 'local-disk'
    };
  }

  static async deleteFile(fileNameOrUrl: string): Promise<boolean> {
    const filename = path.basename(fileNameOrUrl);
    let deleted = false;
    try {
      const container = await this.getContainerClient();
      if (container) {
        const res = await container.getBlockBlobClient(filename).deleteIfExists();
        if (res.succeeded) deleted = true;
      }
    } catch (err) {
      console.warn('[StorageService] Azure Blob delete error:', err);
    }

    try {
      const fullPath = this.getFilePath(filename);
      if (fs.existsSync(fullPath)) {
        await fs.promises.unlink(fullPath);
        deleted = true;
      }
    } catch {
      // ignore local disk cleanup error
    }

    return deleted;
  }
}
