import { PipeTransform, Injectable, BadRequestException } from '@nestjs/common';

@Injectable()
export class FileSizeValidationPipe implements PipeTransform {
  constructor(private readonly maxSize: number = 5 * 1024 * 1024) {} // 5MB default

  transform(value: Express.Multer.File) {
    if (value.size > this.maxSize) {
      throw new BadRequestException(
        `File size exceeds maximum allowed size of ${this.maxSize / (1024 * 1024)}MB`,
      );
    }
    return value;
  }
}

@Injectable()
export class FileTypeValidationPipe implements PipeTransform {
  constructor(private readonly allowedTypes: string[]) {}

  transform(value: Express.Multer.File) {
    if (!this.allowedTypes.includes(value.mimetype)) {
      throw new BadRequestException(
        `File type ${value.mimetype} is not allowed. Allowed types: ${this.allowedTypes.join(', ')}`,
      );
    }
    return value;
  }
}
