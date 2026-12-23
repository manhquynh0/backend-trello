import { cardService } from '~/services/cardService'
import { cardModel } from '~/models/cardModel'
import { columnModel } from '~/models/columnModel'
import { userModel } from '~/models/userModel'
import { redisHelper } from '~/helpers/redisHelper'
import { CloudinaryProvider } from '~/providers/CloudinaryProvider'
import { automationService } from '~/services/automationService'
import { StatusCodes } from 'http-status-codes'
import { ObjectId } from 'mongodb'

jest.mock('~/models/cardModel', () => ({
  cardModel: {
    createNew: jest.fn(),
    findOneById: jest.fn(),
    getDetails: jest.fn(),
    updatedCard: jest.fn(),
    unshiftAttachment: jest.fn(),
    unshiftComment: jest.fn(),
    updateMembers: jest.fn(),
    deleteAttachment: jest.fn(),
    createdLabel: jest.fn(),
    archivedCard: jest.fn(),
    updateLabel: jest.fn(),
    getLabels: jest.fn(),
    createdChecklist: jest.fn(),
    updatedChecklist: jest.fn(),
    deletedChecklist: jest.fn(),
    createdChecklistItem: jest.fn(),
    updatedChecklistItem: jest.fn(),
    deletedChecklistItem: jest.fn(),
    appendActivity: jest.fn()
  }
}))

jest.mock('~/models/columnModel', () => ({
  columnModel: {
    pushCardOrderIds: jest.fn(),
    findOneById: jest.fn(),
    updatedColumn: jest.fn()
  }
}))

jest.mock('~/services/automationService', () => ({
  automationService: {
    onChecklistUpdated: jest.fn()
  }
}))

jest.mock('~/models/userModel', () => ({
  userModel: {
    findOneById: jest.fn()
  }
}))

jest.mock('~/helpers/redisHelper', () => ({
  redisHelper: {
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn()
  }
}))

jest.mock('~/providers/CloudinaryProvider', () => ({
  CloudinaryProvider: {
    streamUpload: jest.fn()
  }
}))

describe('cardService', () => {
  const cardId = new ObjectId().toString()
  const userId = new ObjectId().toString()
  const userInfor = { _id: userId, email: 'user@test.com' }

  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('createNew', () => {
    it('should create card, push to column, append activity, and delete board cache', async () => {
      const insertedId = new ObjectId()
      cardModel.createNew.mockResolvedValue({ insertedId })
      const fakeCard = { _id: insertedId, title: 'Card 1', columnId: 'col1', boardId: 'board1' }
      cardModel.findOneById.mockResolvedValue(fakeCard)
      columnModel.pushCardOrderIds.mockResolvedValue(true)
      columnModel.findOneById.mockResolvedValue({ _id: 'col1', title: 'To Do' })
      cardModel.appendActivity.mockResolvedValue(true)

      const result = await cardService.createNew({ title: 'Card 1', boardId: 'board1' })

      expect(cardModel.createNew).toHaveBeenCalledWith({ title: 'Card 1', boardId: 'board1' })
      expect(columnModel.pushCardOrderIds).toHaveBeenCalledWith(fakeCard)
      expect(columnModel.findOneById).toHaveBeenCalledWith('col1')
      expect(cardModel.appendActivity).toHaveBeenCalledWith(
        fakeCard._id,
        expect.objectContaining({ type: 'CARD_CREATED' })
      )
      expect(redisHelper.del).toHaveBeenCalledWith('board:board1')
      expect(result).toEqual(fakeCard)
    })

    it('should auto-add creator to memberIds when userInfor is provided', async () => {
      const insertedId = new ObjectId()
      cardModel.createNew.mockResolvedValue({ insertedId })
      const fakeCard = { _id: insertedId, title: 'Card 2', columnId: 'col1', boardId: 'board1' }
      cardModel.findOneById.mockResolvedValue(fakeCard)
      userModel.findOneById.mockResolvedValue({ _id: userId, displayName: 'User' })
      columnModel.findOneById.mockResolvedValue({ _id: 'col1', title: 'To Do' })

      await cardService.createNew({ title: 'Card 2', boardId: 'board1' }, userInfor)

      expect(cardModel.createNew).toHaveBeenCalledWith({
        title: 'Card 2',
        boardId: 'board1',
        memberIds: [userId]
      })
    })
  })

  describe('getDetails', () => {
    it('should return cached card if present in Redis', async () => {
      const cached = { _id: cardId, title: 'Cached Card' }
      redisHelper.get.mockResolvedValue(cached)

      const result = await cardService.getDetails(cardId)

      expect(result).toEqual(cached)
      expect(cardModel.getDetails).not.toHaveBeenCalled()
    })

    it('should throw 404 if card not found', async () => {
      redisHelper.get.mockResolvedValue(null)
      cardModel.getDetails.mockResolvedValue(null)

      await expect(cardService.getDetails(cardId)).rejects.toMatchObject({
        statusCode: StatusCodes.NOT_FOUND,
        message: 'Card Not Found!'
      })
    })

    it('should query DB and cache card if not in Redis', async () => {
      const card = { _id: cardId, title: 'DB Card' }
      redisHelper.get.mockResolvedValue(null)
      cardModel.getDetails.mockResolvedValue(card)

      const result = await cardService.getDetails(cardId)

      expect(redisHelper.set).toHaveBeenCalledWith(`card:${cardId}`, card)
      expect(result).toEqual(card)
    })
  })

  describe('updatedCard', () => {
    const prevCard = { _id: cardId, title: 'Old Title', boardId: 'board1', columnId: 'col1' }

    it('should throw 404 if card not found', async () => {
      cardModel.findOneById.mockResolvedValue(null)
      await expect(cardService.updatedCard(cardId, { title: 'Updated' }, null, null, userInfor)).rejects.toMatchObject({
        statusCode: StatusCodes.NOT_FOUND,
        message: 'Card Not Found!'
      })
    })

    it('should update card cover when cover file is passed', async () => {
      const updated = { _id: cardId, boardId: 'board1', cover: 'https://cloudinary.com/cover.jpg' }
      cardModel.findOneById.mockResolvedValueOnce(prevCard).mockResolvedValueOnce(updated)
      userModel.findOneById.mockResolvedValue({ _id: userId, displayName: 'User' })
      CloudinaryProvider.streamUpload.mockResolvedValue({ secure_url: 'https://cloudinary.com/cover.jpg' })
      cardModel.updatedCard.mockResolvedValue(updated)

      const coverFile = { buffer: Buffer.from('img') }
      const result = await cardService.updatedCard(cardId, {}, coverFile, null, userInfor)

      expect(CloudinaryProvider.streamUpload).toHaveBeenCalledWith(coverFile.buffer, 'card-covers')
      expect(cardModel.appendActivity).toHaveBeenCalledWith(
        cardId,
        expect.objectContaining({ type: 'CARD_COVER_UPDATED' })
      )
      expect(redisHelper.del).toHaveBeenCalledWith(`card:${cardId}`)
      expect(redisHelper.del).toHaveBeenCalledWith('board:board1')
      expect(result.cover).toBe('https://cloudinary.com/cover.jpg')
    })

    it('should upload attachment when attachment file is passed', async () => {
      cardModel.findOneById.mockResolvedValue(prevCard)
      userModel.findOneById.mockResolvedValue({ _id: userId, avatar: 'avt.jpg', displayName: 'User' })
      CloudinaryProvider.streamUpload.mockResolvedValue({ public_id: 'p1', secure_url: 'https://cloudinary.com/att.pdf' })
      cardModel.unshiftAttachment.mockResolvedValue({ _id: cardId, boardId: 'board1' })

      const attFile = { buffer: Buffer.from('doc'), mimetype: 'application/pdf', originalname: 'doc.pdf' }
      await cardService.updatedCard(cardId, {}, null, attFile, userInfor)

      expect(cardModel.unshiftAttachment).toHaveBeenCalledWith(cardId, expect.objectContaining({ publicId: 'p1' }))
      expect(cardModel.appendActivity).toHaveBeenCalledWith(
        cardId,
        expect.objectContaining({ type: 'ATTACHMENT_ADDED' })
      )
      expect(redisHelper.del).toHaveBeenCalledWith(`card:${cardId}`)
      expect(redisHelper.del).toHaveBeenCalledWith('board:board1')
    })

    it('should add comment when commentToAdd is in payload', async () => {
      cardModel.findOneById.mockResolvedValue(prevCard)
      userModel.findOneById.mockResolvedValue({ _id: userId })
      cardModel.unshiftComment.mockResolvedValue({ _id: cardId, boardId: 'board1' })

      await cardService.updatedCard(cardId, { commentToAdd: { content: 'Great job' } }, null, null, userInfor)

      expect(cardModel.unshiftComment).toHaveBeenCalledWith(
        cardId,
        expect.objectContaining({ content: 'Great job', userId, userEmail: userInfor.email })
      )
    })

    it('should update members when incomingMemberInfo is in payload', async () => {
      cardModel.findOneById.mockResolvedValue(prevCard)
      userModel.findOneById.mockResolvedValue({ _id: userId, displayName: 'User' })
      cardModel.updateMembers.mockResolvedValue({ _id: cardId, boardId: 'board1' })

      await cardService.updatedCard(cardId, { incomingMemberInfo: { userId, action: 'ADD' } }, null, null, userInfor)

      expect(cardModel.updateMembers).toHaveBeenCalledWith(cardId, { userId, action: 'ADD' })
      expect(cardModel.appendActivity).toHaveBeenCalledWith(
        cardId,
        expect.objectContaining({ type: 'MEMBER_JOINED' })
      )
    })

    it('should do regular card update and check checklist automation when checkList is passed', async () => {
      const updated = { _id: cardId, boardId: 'board1', title: 'Updated', checkList: [] }
      cardModel.findOneById.mockResolvedValueOnce(prevCard).mockResolvedValueOnce(updated)
      userModel.findOneById.mockResolvedValue({ _id: userId })
      cardModel.updatedCard.mockResolvedValue(updated)
      automationService.onChecklistUpdated.mockResolvedValue({ applied: false })

      await cardService.updatedCard(cardId, { title: 'Updated', checkList: [] }, null, null, userInfor)

      expect(cardModel.updatedCard).toHaveBeenCalledWith(cardId, expect.objectContaining({ title: 'Updated' }))
      expect(cardModel.appendActivity).toHaveBeenCalledWith(
        cardId,
        expect.objectContaining({ type: 'CARD_TITLE_UPDATED' })
      )
      expect(automationService.onChecklistUpdated).toHaveBeenCalledWith(updated)
    })
  })

  describe('attachments', () => {
    it('deleteAttachment should throw 404 if attachment not found', async () => {
      cardModel.deleteAttachment.mockResolvedValue(null)
      await expect(cardService.deleteAttachment(cardId, 'att1', userInfor)).rejects.toMatchObject({
        statusCode: StatusCodes.NOT_FOUND
      })
    })

    it('deleteAttachment should delete, append activity, clear cache, and return latest card', async () => {
      const latestCard = { _id: cardId, boardId: 'board1', attachments: [] }
      cardModel.deleteAttachment.mockResolvedValue({ _id: cardId, boardId: 'board1' })
      userModel.findOneById.mockResolvedValue({ _id: userId, displayName: 'U' })
      cardModel.findOneById.mockResolvedValue(latestCard)

      const result = await cardService.deleteAttachment(cardId, 'att1', userInfor)

      expect(cardModel.appendActivity).toHaveBeenCalledWith(
        cardId,
        expect.objectContaining({ type: 'ATTACHMENT_DELETED' })
      )
      expect(redisHelper.del).toHaveBeenCalledWith(`card:${cardId}`)
      expect(redisHelper.del).toHaveBeenCalledWith('board:board1')
      expect(result).toEqual(latestCard)
    })

    it('createdAttachment should create attachment, append activity, and delete cache', async () => {
      const latestCard = { _id: cardId, boardId: 'board1', attachments: [{ name: 'img.png' }] }
      userModel.findOneById.mockResolvedValue({ _id: userId, avatar: 'a.jpg', displayName: 'U' })
      cardModel.unshiftAttachment.mockResolvedValue({ _id: cardId, boardId: 'board1' })
      cardModel.findOneById.mockResolvedValue(latestCard)

      const reqBody = {
        attachments: [{ url: 'http://img.png', filetype: 'image/png', name: 'img.png' }]
      }
      const result = await cardService.createdAttachment(cardId, reqBody, userInfor)

      expect(cardModel.unshiftAttachment).toHaveBeenCalled()
      expect(cardModel.appendActivity).toHaveBeenCalledWith(
        cardId,
        expect.objectContaining({ type: 'ATTACHMENT_ADDED' })
      )
      expect(redisHelper.del).toHaveBeenCalledWith(`card:${cardId}`)
      expect(redisHelper.del).toHaveBeenCalledWith('board:board1')
      expect(result).toEqual(latestCard)
    })
  })

  describe('archivedCard', () => {
    it('should archive card, append activity, and clear cache', async () => {
      cardModel.archivedCard.mockResolvedValue({ _destroy: true, boardId: 'board1' })
      userModel.findOneById.mockResolvedValue({ _id: userId, displayName: 'U' })

      const result = await cardService.archivedCard(cardId, userInfor)

      expect(cardModel.appendActivity).toHaveBeenCalledWith(
        cardId,
        expect.objectContaining({ type: 'CARD_ARCHIVED' })
      )
      expect(redisHelper.del).toHaveBeenCalledWith(`card:${cardId}`)
      expect(redisHelper.del).toHaveBeenCalledWith('board:board1')
      expect(result).toEqual({ _destroy: true, boardId: 'board1' })
    })

    it('should throw 404 if card not found', async () => {
      cardModel.archivedCard.mockResolvedValue(null)
      await expect(cardService.archivedCard(cardId, userInfor)).rejects.toMatchObject({
        statusCode: StatusCodes.NOT_FOUND
      })
    })
  })

  describe('checklists', () => {
    it('createdChecklist should create checklist, append activity, and clear cache', async () => {
      const latestCard = { _id: cardId, boardId: 'board1', checkList: [{ name: 'My Checklist' }] }
      cardModel.createdChecklist.mockResolvedValue({ _id: cardId, boardId: 'board1' })
      userModel.findOneById.mockResolvedValue({ _id: userId, displayName: 'U' })
      cardModel.findOneById.mockResolvedValue(latestCard)

      const result = await cardService.createdChecklist(cardId, { name: 'My Checklist' }, userInfor)

      expect(cardModel.createdChecklist).toHaveBeenCalledWith(
        cardId,
        expect.objectContaining({ name: 'My Checklist', isSuccess: false, subItems: [] })
      )
      expect(cardModel.appendActivity).toHaveBeenCalledWith(
        cardId,
        expect.objectContaining({ type: 'CHECKLIST_ADDED' })
      )
      expect(redisHelper.del).toHaveBeenCalledWith(`card:${cardId}`)
      expect(redisHelper.del).toHaveBeenCalledWith('board:board1')
      expect(result).toEqual(latestCard)
    })

    it('updatedChecklist should update checklist, append activity, and clear cache', async () => {
      const latestCard = { _id: cardId, boardId: 'board1', checkList: [{ _id: 'chk1', name: 'Renamed' }] }
      cardModel.updatedChecklist.mockResolvedValue({ _id: cardId, boardId: 'board1' })
      userModel.findOneById.mockResolvedValue({ _id: userId, displayName: 'U' })
      cardModel.findOneById.mockResolvedValue(latestCard)

      const result = await cardService.updatedChecklist(cardId, 'chk1', { name: 'Renamed' }, userInfor)

      expect(cardModel.updatedChecklist).toHaveBeenCalledWith(cardId, 'chk1', { name: 'Renamed' })
      expect(cardModel.appendActivity).toHaveBeenCalledWith(
        cardId,
        expect.objectContaining({ type: 'CHECKLIST_UPDATED' })
      )
      expect(redisHelper.del).toHaveBeenCalledWith(`card:${cardId}`)
      expect(redisHelper.del).toHaveBeenCalledWith('board:board1')
      expect(result).toEqual(latestCard)
    })

    it('updatedChecklist should throw 404 if card or checklist not found', async () => {
      cardModel.updatedChecklist.mockResolvedValue(null)
      await expect(cardService.updatedChecklist(cardId, 'chk1', { name: 'Renamed' }, userInfor)).rejects.toMatchObject({
        statusCode: StatusCodes.NOT_FOUND,
        message: 'Card or Checklist Not Found!'
      })
    })

    it('deletedChecklist should delete checklist, append activity, and clear cache', async () => {
      const latestCard = { _id: cardId, boardId: 'board1', checkList: [] }
      cardModel.deletedChecklist.mockResolvedValue({ _id: cardId, boardId: 'board1' })
      userModel.findOneById.mockResolvedValue({ _id: userId, displayName: 'U' })
      cardModel.findOneById.mockResolvedValue(latestCard)

      const result = await cardService.deletedChecklist(cardId, 'chk1', userInfor)

      expect(cardModel.deletedChecklist).toHaveBeenCalledWith(cardId, 'chk1')
      expect(cardModel.appendActivity).toHaveBeenCalledWith(
        cardId,
        expect.objectContaining({ type: 'CHECKLIST_DELETED' })
      )
      expect(redisHelper.del).toHaveBeenCalledWith(`card:${cardId}`)
      expect(redisHelper.del).toHaveBeenCalledWith('board:board1')
      expect(result).toEqual(latestCard)
    })

    it('deletedChecklist should throw 404 if card or checklist not found', async () => {
      cardModel.deletedChecklist.mockResolvedValue(null)
      await expect(cardService.deletedChecklist(cardId, 'chk1', userInfor)).rejects.toMatchObject({
        statusCode: StatusCodes.NOT_FOUND,
        message: 'Card or Checklist Not Found!'
      })
    })

    it('createdChecklistItem should add item, append activity, and clear cache', async () => {
      const latestCard = { _id: cardId, boardId: 'board1' }
      cardModel.createdChecklistItem.mockResolvedValue({ _id: cardId, boardId: 'board1' })
      userModel.findOneById.mockResolvedValue({ _id: userId, displayName: 'U' })
      cardModel.findOneById.mockResolvedValue(latestCard)

      const result = await cardService.createdChecklistItem(cardId, 'chk1', { name: 'Item 1' }, userInfor)

      expect(cardModel.createdChecklistItem).toHaveBeenCalledWith(
        cardId,
        'chk1',
        expect.objectContaining({ name: 'Item 1', _id: expect.any(String) })
      )
      expect(cardModel.appendActivity).toHaveBeenCalledWith(
        cardId,
        expect.objectContaining({ type: 'CHECKLIST_ITEM_ADDED' })
      )
      expect(redisHelper.del).toHaveBeenCalledWith(`card:${cardId}`)
      expect(redisHelper.del).toHaveBeenCalledWith('board:board1')
      expect(result).toEqual(latestCard)
    })

    it('createdChecklistItem should throw 404 if checklist not found', async () => {
      cardModel.createdChecklistItem.mockResolvedValue(null)
      await expect(cardService.createdChecklistItem(cardId, 'chk1', { name: 'Item 1' }, userInfor)).rejects.toMatchObject({
        statusCode: StatusCodes.NOT_FOUND
      })
    })

    it('updatedChecklistItem should update item, run automation when completed, and clear cache', async () => {
      const updatedCard = { _id: cardId, boardId: 'board1' }
      const latestCard = { _id: cardId, boardId: 'board1', columnId: 'colDone' }
      cardModel.updatedChecklistItem.mockResolvedValue(updatedCard)
      userModel.findOneById.mockResolvedValue({ _id: userId, displayName: 'U' })
      automationService.onChecklistUpdated.mockResolvedValue({ applied: true, card: latestCard })
      cardModel.findOneById.mockResolvedValue(latestCard)

      const result = await cardService.updatedChecklistItem(cardId, 'chk1', 'item1', { isSuccess: true }, userInfor)

      expect(cardModel.updatedChecklistItem).toHaveBeenCalledWith(cardId, 'chk1', 'item1', { isSuccess: true })
      expect(cardModel.appendActivity).toHaveBeenCalledWith(
        cardId,
        expect.objectContaining({ type: 'CHECKLIST_ITEM_COMPLETED' })
      )
      expect(redisHelper.del).toHaveBeenCalledWith(`card:${cardId}`)
      expect(redisHelper.del).toHaveBeenCalledWith('board:board1')
      expect(automationService.onChecklistUpdated).toHaveBeenCalledWith(updatedCard)
      expect(result).toEqual(latestCard)
    })

    it('updatedChecklistItem should append CHECKLIST_ITEM_UPDATED when renaming without calling automation', async () => {
      const updatedCard = { _id: cardId, boardId: 'board1' }
      cardModel.updatedChecklistItem.mockResolvedValue(updatedCard)
      userModel.findOneById.mockResolvedValue({ _id: userId, displayName: 'U' })
      cardModel.findOneById.mockResolvedValue(updatedCard)

      const result = await cardService.updatedChecklistItem(cardId, 'chk1', 'item1', { name: 'New Item Name' }, userInfor)

      expect(cardModel.appendActivity).toHaveBeenCalledWith(
        cardId,
        expect.objectContaining({ type: 'CHECKLIST_ITEM_UPDATED' })
      )
      expect(automationService.onChecklistUpdated).not.toHaveBeenCalled()
      expect(result).toEqual(updatedCard)
    })

    it('updatedChecklistItem should throw 404 if card, checklist, or item not found', async () => {
      cardModel.updatedChecklistItem.mockResolvedValue(null)
      await expect(
        cardService.updatedChecklistItem(cardId, 'chk1', 'item1', { isSuccess: true }, userInfor)
      ).rejects.toMatchObject({
        statusCode: StatusCodes.NOT_FOUND,
        message: 'Card, Checklist or Item Not Found!'
      })
    })

    it('deletedChecklistItem should delete item, append activity, and clear cache', async () => {
      const latestCard = { _id: cardId, boardId: 'board1' }
      cardModel.deletedChecklistItem.mockResolvedValue({ _id: cardId, boardId: 'board1' })
      userModel.findOneById.mockResolvedValue({ _id: userId, displayName: 'U' })
      cardModel.findOneById.mockResolvedValue(latestCard)

      const result = await cardService.deletedChecklistItem(cardId, 'chk1', 'item1', userInfor)

      expect(cardModel.deletedChecklistItem).toHaveBeenCalledWith(cardId, 'chk1', 'item1')
      expect(cardModel.appendActivity).toHaveBeenCalledWith(
        cardId,
        expect.objectContaining({ type: 'CHECKLIST_ITEM_DELETED' })
      )
      expect(redisHelper.del).toHaveBeenCalledWith(`card:${cardId}`)
      expect(redisHelper.del).toHaveBeenCalledWith('board:board1')
      expect(result).toEqual(latestCard)
    })

    it('deletedChecklistItem should throw 404 if card, checklist, or item not found', async () => {
      cardModel.deletedChecklistItem.mockResolvedValue(null)
      await expect(cardService.deletedChecklistItem(cardId, 'chk1', 'item1', userInfor)).rejects.toMatchObject({
        statusCode: StatusCodes.NOT_FOUND,
        message: 'Card, Checklist or Item Not Found!'
      })
    })
  })
})
