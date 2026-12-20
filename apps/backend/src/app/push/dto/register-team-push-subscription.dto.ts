import type { PushLeadTime } from '../../database/schema';
import type { PushSubscriptionDto } from './register-push-reminder.dto';

export class RegisterTeamPushSubscriptionDto {
  teamId!: number;
  notifyKickoff?: boolean;
  leadTime?: PushLeadTime;
  notifyResults?: boolean;
  subscription?: PushSubscriptionDto;
  endpoint?: string;
  p256dh?: string;
  auth?: string;
}
