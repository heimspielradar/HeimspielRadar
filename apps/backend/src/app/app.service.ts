import { Injectable } from '@nestjs/common';
import { ApiResponse } from '@heimspielradar/shared-types';

@Injectable()
export class AppService {
  getData(): ApiResponse {
    return { message: 'Hello from Sunday League API' };
  }
}
