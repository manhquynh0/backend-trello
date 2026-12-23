export const userRoomName = (userId) => `user:${userId}`

export const inviteUserToBoardSocket = (socket) => {
  const currentUserId = socket.user?._id?.toString()

  socket.on('FE_USER_INVITED_TO_BOARD', (invitation) => {
    const inviteeId = invitation?.inviteeId?.toString()
    const inviterId = invitation?.inviterId?.toString()
    // Chỉ cho phép gửi đúng lời mời do chính mình tạo tới đúng người nhận (không broadcast toàn server)
    if (!inviteeId || !currentUserId || inviterId !== currentUserId) return
    socket.to(userRoomName(inviteeId)).emit('BE_USER_INVITED_TO_BOARD', invitation)
  })
}
