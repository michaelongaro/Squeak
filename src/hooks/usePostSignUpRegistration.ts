import { useClerk, useAuth } from "@clerk/nextjs";
import { useEffect } from "react";
import { api } from "~/utils/api";

function usePostSignUpRegistration() {
  const { user } = useClerk();
  const { isSignedIn } = useAuth();
  const ctx = api.useUtils();

  const { data: isUserRegistered, isPending: isRegistrationPending } =
    api.users.isUserRegistered.useQuery(user?.id ?? "", {
      enabled: Boolean(user?.id && isSignedIn),
    });

  const { mutate: addNewUser } = api.users.create.useMutation({
    onSuccess: () => {
      void ctx.users.getUserByID.invalidate();
      void ctx.friends.list.invalidate();
    },
  });

  useEffect(() => {
    if (isRegistrationPending || !isSignedIn || isUserRegistered || !user) return;

    addNewUser(user.id);
  }, [isRegistrationPending, isSignedIn, isUserRegistered, user, addNewUser]);

  return null;
}

export default usePostSignUpRegistration;
