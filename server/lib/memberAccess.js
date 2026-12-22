function canAccessMember(user, member) {
  return user?.role !== 'Trainer' || Boolean(user.trainerId && member?.trainerId === user.trainerId);
}

function scopeMembers(user, members) {
  return user?.role === 'Trainer'
    ? members.filter(member => canAccessMember(user, member))
    : members;
}

module.exports = { canAccessMember, scopeMembers };
