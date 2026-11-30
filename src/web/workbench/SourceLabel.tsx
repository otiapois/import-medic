import { Fragment } from 'react';

export function SourceLabel({ text }: { text: string }) {
  return <bdi>{text.match(/.{1,24}/gsu)?.map((part, index) => (
    <Fragment key={index}>{index > 0 && <wbr />}{part}</Fragment>
  ))}</bdi>;
}
