import { Types } from 'mongoose';
import { Activity, Team, User, Workout } from '../models/index.js';

export async function listActivities() {
  return Activity.find().lean();
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input);
}

export async function createActivity(input: unknown) {
  if (!isRecord(input)) {
    throw Object.assign(new Error('Activity details are required'), { status: 400 });
  }

  const { userId, teamId, type, minutes } = input;
  if (
    typeof userId !== 'string' ||
    typeof teamId !== 'string' ||
    typeof type !== 'string' ||
    !type.trim() ||
    typeof minutes !== 'number' ||
    !Number.isFinite(minutes) ||
    minutes <= 0
  ) {
    throw Object.assign(new Error('Valid userId, teamId, type, and positive minutes are required'), { status: 400 });
  }
  if (!Types.ObjectId.isValid(userId) || !Types.ObjectId.isValid(teamId)) {
    throw Object.assign(new Error('userId and teamId must be valid IDs'), { status: 400 });
  }

  const [user, team] = await Promise.all([User.findById(userId), Team.findById(teamId)]);
  if (!user || !team) {
    throw Object.assign(new Error('User or team was not found'), { status: 404 });
  }

  return Activity.create({
    user: user._id,
    team: team._id,
    type: type.trim(),
    minutes,
    points: minutes,
    occurredAt: new Date(),
  });
}

export async function listTeams() {
  return Team.find().lean();
}

export async function createTeam(input: unknown) {
  if (!isRecord(input)) {
    throw Object.assign(new Error('Team details are required'), { status: 400 });
  }

  const { name, mascot, members = [] } = input;
  if (typeof name !== 'string' || !name.trim() || typeof mascot !== 'string' || !mascot.trim()) {
    throw Object.assign(new Error('Team name and mascot are required'), { status: 400 });
  }
  if (
    !Array.isArray(members) ||
    members.some((member) => typeof member !== 'string' || !Types.ObjectId.isValid(member))
  ) {
    throw Object.assign(new Error('Team members must be valid user IDs'), { status: 400 });
  }

  const memberIds = [...new Set(members.map((member) => new Types.ObjectId(member).toString()))];
  const users = memberIds.length ? await User.find({ _id: { $in: memberIds } }).select('_id team') : [];
  if (users.length !== memberIds.length) {
    throw Object.assign(new Error('One or more team members were not found'), { status: 404 });
  }
  if (users.some((user) => user.team)) {
    throw Object.assign(new Error('One or more team members already belong to a team'), { status: 409 });
  }

  const team = await Team.create({
    name: name.trim(),
    mascot: mascot.trim(),
    members: users.map(({ _id }) => _id),
  });
  if (users.length) {
    await User.updateMany({ _id: { $in: users.map(({ _id }) => _id) } }, { $set: { team: team._id } });
  }
  return team;
}

export async function getLeaderboard() {
  const totals = await Activity.aggregate<{ _id: Types.ObjectId; totalPoints: number }>([
    { $group: { _id: '$team', totalPoints: { $sum: '$points' } } },
    { $sort: { totalPoints: -1 } },
  ]);
  const teams = await Team.find({ _id: { $in: totals.map(({ _id }) => _id) } }).select('name').lean();
  const teamNames = new Map(teams.map(({ _id, name }) => [_id.toString(), name]));

  return totals
    .flatMap(({ _id, totalPoints }) => {
      const teamName = teamNames.get(_id.toString());
      return teamName === undefined ? [] : [{ teamName, totalPoints }];
    })
    .map((team, index) => ({ ...team, rank: index + 1 }));
}

export async function suggestWorkouts(userEmail: string) {
  const user = await User.findOne({ email: userEmail });
  if (!user) {
    throw Object.assign(new Error('User was not found'), { status: 404 });
  }

  const [recentActivity, workouts] = await Promise.all([
    Activity.findOne({ user: user._id }).sort({ occurredAt: -1 }).lean(),
    Workout.find().lean(),
  ]);
  const goalFocus = user.fitnessGoal.trim().toLowerCase();
  const activityFocus = recentActivity?.type.trim().toLowerCase();
  const goalMatches = workouts.filter((workout) => workout.focus.toLowerCase() === goalFocus);
  const goalMatchIds = new Set(goalMatches.map(({ _id }) => _id.toString()));
  const activityMatches = activityFocus
    ? workouts.filter((workout) => workout.focus.toLowerCase() === activityFocus && !goalMatchIds.has(workout._id.toString()))
    : [];

  return [
    ...goalMatches.map((workout) => ({
      ...workout,
      reason: `Recommended because it matches your ${user.fitnessGoal} goal.`,
    })),
    ...activityMatches.map((workout) => ({
      ...workout,
      reason: `Recommended to build on your recent ${recentActivity?.type} activity.`,
    })),
  ];
}

export { User };
