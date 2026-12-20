import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { RegisterPushReminderDto } from './dto/register-push-reminder.dto';
import { RegisterTeamPushSubscriptionDto } from './dto/register-team-push-subscription.dto';
import { PushService } from './push.service';

@Controller('push')
export class PushController {
  constructor(private readonly pushService: PushService) {}

  @Get('vapid-public-key')
  getVapidPublicKey() {
    return this.pushService.getVapidPublicKey();
  }

  @Post('reminders')
  @HttpCode(HttpStatus.CREATED)
  async registerReminder(@Body() dto: RegisterPushReminderDto) {
    return await this.pushService.registerReminder(dto);
  }

  @Delete('reminders/:matchId')
  @HttpCode(HttpStatus.OK)
  async deleteReminder(
    @Param('matchId', ParseIntPipe) matchId: number,
    @Query('endpoint') queryEndpoint?: string,
    @Body('endpoint') bodyEndpoint?: string,
  ) {
    const endpoint = queryEndpoint || bodyEndpoint;

    return await this.pushService.deleteReminder(matchId, endpoint);
  }

  @Get('team-subscriptions')
  async listTeamSubscriptions(@Query('endpoint') endpoint?: string) {
    return await this.pushService.listTeamSubscriptions(endpoint);
  }

  @Post('team-subscriptions')
  @HttpCode(HttpStatus.CREATED)
  async upsertTeamSubscription(@Body() dto: RegisterTeamPushSubscriptionDto) {
    return await this.pushService.upsertTeamSubscription(dto);
  }

  @Delete('team-subscriptions/:teamId')
  @HttpCode(HttpStatus.OK)
  async deleteTeamSubscription(
    @Param('teamId', ParseIntPipe) teamId: number,
    @Query('endpoint') queryEndpoint?: string,
    @Body('endpoint') bodyEndpoint?: string,
  ) {
    const endpoint = queryEndpoint || bodyEndpoint;

    return await this.pushService.deleteTeamSubscription(teamId, endpoint);
  }
}
