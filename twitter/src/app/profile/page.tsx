import Landing from "@/components/Landing";
import Mainlayout from "@/components/layout/Mainlayout";

export default function ProfileRoute() {
  return (
    <Mainlayout initialPage="profile">
      <Landing />
    </Mainlayout>
  );
}
