import type { ApiEnvelope, CustomerProfile, UpdateNicknameRequest } from "@lingdian/contracts";
import { buildApiUrl } from "@/config/api";
import { request, RequestError, withCustomerSession } from "./request";

function uploadAvatarOnce(filePath: string, token?: string): Promise<CustomerProfile> {
  return new Promise((resolve, reject) => {
    if (!token) {
      reject(new RequestError("登录状态已失效，请重新登录。", 401));
      return;
    }
    uni.uploadFile({
      url: buildApiUrl("/auth/profile/avatar"),
      filePath,
      name: "avatar",
      header: { Authorization: `Bearer ${token}` },
      success(response) {
        let envelope: ApiEnvelope<CustomerProfile> | undefined;
        try {
          envelope = JSON.parse(response.data) as ApiEnvelope<CustomerProfile>;
        } catch {
          reject(new RequestError("头像上传失败，请稍后重试。", response.statusCode));
          return;
        }
        if (
          response.statusCode >= 200 &&
          response.statusCode < 300 &&
          envelope &&
          typeof envelope === "object" &&
          envelope.code === 0 &&
          envelope.data
        ) {
          resolve(envelope.data);
          return;
        }
        reject(new RequestError(
          response.statusCode === 401 ? "登录状态已失效，请重新登录。" : "头像上传失败，请稍后重试。",
          response.statusCode,
        ));
      },
      fail(error) {
        reject(new RequestError(error.errMsg || "头像上传失败，请稍后重试。"));
      },
    });
  });
}

export const profile = {
  getNickname(): Promise<Pick<CustomerProfile, "nickname">> {
    return request("/auth/profile/nickname");
  },

  get(): Promise<CustomerProfile> {
    return request("/auth/profile");
  },

  updateNickname(nickname: string): Promise<{ nickname: string }> {
    const data: UpdateNicknameRequest = { nickname };
    return request("/auth/profile/nickname", { method: "PATCH", data });
  },

  uploadAvatar(filePath: string): Promise<CustomerProfile> {
    return withCustomerSession((token) => uploadAvatarOnce(filePath, token));
  },
};
