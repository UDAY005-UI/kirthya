import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AdminOnly } from '../auth/roles.decorator';
import { CloudinaryService, type SignedUpload } from './cloudinary.service';
import { SignUploadDto } from './media.dto';

@AdminOnly()
@Controller('admin/media')
export class MediaController {
  constructor(private readonly cloudinary: CloudinaryService) {}

  @Post('sign')
  @HttpCode(200)
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  sign(@Body() body: SignUploadDto): SignedUpload {
    return this.cloudinary.signUpload(body.purpose);
  }
}
