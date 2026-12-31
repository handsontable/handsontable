/**
 * @class ColumnFilter
 */
class ColumnFilter {
  /**
   * @type {number}
   */
  offset;
  /**
   * @type {number}
   */
  total;
  /**
   * @type {number}
   */
  countTH;

  /**
   * @param {number} offset The scroll horizontal offset.
   * @param {number} total The total width of the table.
   * @param {number} countTH The number of rendered row headers.
   */
  // SPIKE: the number of frozen start columns rendered before the virtual band (a piecewise band).
  frozen;

  constructor(offset: number, total: number, countTH: number, frozen = 0) {
    this.frozen = frozen;
    this.offset = offset;
    this.total = total;
    this.countTH = countTH;
  }

  /**
   * @param {number} index The visual column index.
   * @returns {number}
   */
  offsetted(index: number) {
    return index + this.offset;
  }

  /**
   * @param {number} index The visual column index.
   * @returns {number}
   */
  unOffsetted(index: number) {
    return index - this.offset;
  }

  /**
   * @param {number} index The visual column index.
   * @returns {number}
   */
  renderedToSource(index: number) {
    if (this.frozen > 0) {
      return index < this.frozen ? index : index - this.frozen + Math.max(this.offset, this.frozen);
    }

    return this.offsetted(index);
  }

  /**
   * @param {number} index The visual column index.
   * @returns {number}
   */
  sourceToRendered(index: number) {
    if (this.frozen > 0) {
      return index < this.frozen ? index : index - Math.max(this.offset, this.frozen) + this.frozen;
    }

    return this.unOffsetted(index);
  }

  /**
   * @param {number} index The visual column index.
   * @returns {number}
   */
  offsettedTH(index: number) {
    return index - this.countTH;
  }

  /**
   * @param {number} index The visual column index.
   * @returns {number}
   */
  unOffsettedTH(index: number) {
    return index + this.countTH;
  }

  /**
   * @param {number} index The visual column index.
   * @returns {number}
   */
  visibleRowHeadedColumnToSourceColumn(index: number) {
    // SPIKE: a header keeps its place before the band at every band offset.
    if (index < this.countTH) {
      return index - this.countTH;
    }

    return this.renderedToSource(this.offsettedTH(index));
  }

  /**
   * @param {number} index The visual column index.
   * @returns {number}
   */
  sourceColumnToVisibleRowHeadedColumn(index: number) {
    if (index < 0) {
      return this.countTH + index;
    }

    return this.unOffsettedTH(this.sourceToRendered(index));
  }
}

export default ColumnFilter;
