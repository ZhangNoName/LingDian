import { afterEach, assert, expect, test, vi } from "vitest";
import { customerAuth } from "./auth";
import { profile } from "./profile";

afterEach(() => {
  customerAuth.clear();
  uni.removeStorageSync("lingdian_customer_auto_recovery_blocked");
  vi.restoreAllMocks();
});

test("updates only the signed-in user nickname", async () => {
  customerAuth.acceptLogin({
    access_token: "customer-jwt",
    expires_in: 900,
    user: { userId: "customer-1", sessionId: "session-1", audience: "user-api", roles: ["USER"] },
  });
  const requestMock = vi.fn((options: UniApp.RequestOptions) => {
    options.success?.({ statusCode: 200, data: { code: 0, data: { nickname: "灵点用户" } } } as unknown as UniApp.RequestSuccessCallbackResult);
    return { abort() {} } as UniApp.RequestTask;
  });
  Object.assign(uni, { request: requestMock });

  const result = await profile.updateNickname("灵点用户");

  assert.deepEqual(result, { nickname: "灵点用户" });
  assert.match(requestMock.mock.calls[0][0].url, /\/auth\/profile\/nickname$/);
  assert.equal(requestMock.mock.calls[0][0].method, "PATCH");
  assert.equal(requestMock.mock.calls[0][0].header?.Authorization, "Bearer customer-jwt");
  assert.deepEqual(requestMock.mock.calls[0][0].data, { nickname: "灵点用户" });
});

test("loads the signed-in customer profile", async () => {
  customerAuth.acceptLogin({
    access_token: "customer-jwt", expires_in: 900,
    user: { userId: "customer-1", sessionId: "session-1", audience: "user-api", roles: ["USER"] },
  });
  const requestMock = vi.fn((options: UniApp.RequestOptions) => {
    options.success?.({ statusCode: 200, data: { code: 0, data: { nickname: "灵点用户", avatar_data_url: null } } } as unknown as UniApp.RequestSuccessCallbackResult);
    return { abort() {} } as UniApp.RequestTask;
  });
  Object.assign(uni, { request: requestMock });

  assert.deepEqual(await profile.get(), { nickname: "灵点用户", avatar_data_url: null });
  assert.match(requestMock.mock.calls[0][0].url, /\/auth\/profile$/);
});

test("uploads an avatar with the current access token", async () => {
  customerAuth.acceptLogin({
    access_token: "customer-jwt", expires_in: 900,
    user: { userId: "customer-1", sessionId: "session-1", audience: "user-api", roles: ["USER"] },
  });
  const uploadFile = vi.fn((options: UniApp.UploadFileOption) => {
    options.success?.({
      statusCode: 201,
      data: JSON.stringify({ code: 0, data: { nickname: "灵点用户", avatar_data_url: "data:image/png;base64,eA==" } }),
    } as UniApp.UploadFileSuccessCallbackResult);
    return {} as UniApp.UploadTask;
  });
  Object.assign(uni, { uploadFile });

  const result = await profile.uploadAvatar("wxfile://avatar.png");

  assert.equal(result.avatar_data_url, "data:image/png;base64,eA==");
  assert.equal(uploadFile.mock.calls[0][0].name, "avatar");
  assert.equal(uploadFile.mock.calls[0][0].header?.Authorization, "Bearer customer-jwt");
});

test("turns a null upload envelope into the expected upload error", async () => {
  customerAuth.acceptLogin({
    access_token: "customer-jwt", expires_in: 900,
    user: { userId: "customer-1", sessionId: "session-1", audience: "user-api", roles: ["USER"] },
  });
  const uploadFile = vi.fn((options: UniApp.UploadFileOption) => {
    options.success?.({ statusCode: 200, data: "null" } as UniApp.UploadFileSuccessCallbackResult);
    return {} as UniApp.UploadTask;
  });
  Object.assign(uni, { uploadFile });

  await expect(profile.uploadAvatar("wxfile://avatar.png"))
    .rejects.toThrow("头像上传失败，请稍后重试。");
});

test.each([200, 401])("an avatar response with status %i belongs to the initiating session", async (statusCode) => {
  const user = { userId: "first", sessionId: "one", audience: "user-api", roles: ["USER"] } as const;
  customerAuth.acceptLogin({ access_token: "first", expires_in: 900, user: { ...user, roles: ["USER"] } });
  let respond!: NonNullable<UniApp.UploadFileOption["success"]>;
  const uploadFile = vi.fn((options: UniApp.UploadFileOption) => { respond = options.success!; });
  const request = vi.fn();
  Object.assign(uni, { uploadFile, request });

  const pending = profile.uploadAvatar("wxfile://avatar.png");
  customerAuth.acceptLogin({ access_token: "second", expires_in: 900, user: { ...user, userId: "second", sessionId: "two", roles: ["USER"] } });
  respond({ statusCode, data: JSON.stringify({ code: 0, data: { nickname: "first" } }) } as UniApp.UploadFileSuccessCallbackResult);

  await expect(pending).rejects.toThrow();
  expect(uploadFile).toHaveBeenCalledTimes(1);
  expect(request).not.toHaveBeenCalled();
  expect(customerAuth.getAccessToken()).toBe("second");
});
