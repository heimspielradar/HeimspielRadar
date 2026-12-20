import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { ScraperModule } from '../scraper/scraper.module';
import { LeagueStatsService } from './league-stats.service';
import { LeaguesController } from './leagues.controller';
import { MatchesController } from './matches.controller';
import { MatchesService } from './matches.service';
import { PlayerStatsService } from './player-stats.service';

@Module({
  imports: [DatabaseModule, ScraperModule],
  controllers: [MatchesController, LeaguesController],
  providers: [MatchesService, LeagueStatsService, PlayerStatsService],
  exports: [MatchesService, LeagueStatsService, PlayerStatsService],
})
export class MatchesModule {}
